import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.dependencies import WorkspaceAccess, require_workspace_permission
from app.auth.permissions import Permission
from app.db.session import get_db
from app.models.enums import EmailVerificationStatus, EmploymentStatus
from app.models.intelligence import Contact, ContactOrganisation
from app.schemas.duplicates import (
    DuplicateCandidateResponse,
    OrganisationDuplicateReviewResponse,
)
from app.schemas.intelligence import (
    ContactCreate,
    ContactResponse,
    ContactUpdate,
    CurrentEmploymentResponse,
    DataSourceCreate,
    DataSourceResponse,
    DataSourceUpdate,
    EmploymentCreate,
    EmploymentResponse,
    EmploymentUpdate,
    OrganisationCreate,
    OrganisationResponse,
    OrganisationUpdate,
    SourceObservationCreate,
    SourceObservationResponse,
    SourceObservationUpdate,
)
from app.services import intelligence
from app.services.duplicates import (
    describe_match_basis,
    find_organisation_duplicates,
)
from app.services.errors import (
    DuplicateRecordError,
    EmploymentConflictError,
    RecordNotWritableError,
)

router = APIRouter(prefix="/workspaces/{workspace_id}", tags=["prospect-intelligence"])


def _service_error(exc: Exception) -> HTTPException:
    if isinstance(
        exc,
        (DuplicateRecordError, EmploymentConflictError),
    ):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        )
    if isinstance(exc, RecordNotWritableError):
        return HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        )
    if isinstance(exc, ValueError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        )
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="The record conflicts with existing data",
    )


def _contact_response(
    contact: Contact,
    current_employment: ContactOrganisation | None,
) -> ContactResponse:
    response = ContactResponse.model_validate(contact)
    if current_employment is None:
        return response
    return response.model_copy(
        update={
            "current_employment": CurrentEmploymentResponse(
                organisation_id=current_employment.organisation_id,
                organisation_name=current_employment.organisation.name,
                job_title=current_employment.job_title,
                department=current_employment.department,
                seniority=current_employment.seniority,
                employment_status=current_employment.employment_status,
                start_date=current_employment.start_date,
            )
        }
    )


# ---------------------------------------------------------------------------
# Organisations
# ---------------------------------------------------------------------------


@router.get(
    "/organisations",
    response_model=list[OrganisationResponse],
    summary="List organisations visible to the workspace",
)
def read_organisations(
    search: str | None = Query(default=None, max_length=200),
    include_archived: bool = False,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.ORGANISATIONS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[OrganisationResponse]:
    return [
        OrganisationResponse.model_validate(organisation)
        for organisation in intelligence.list_organisations(
            db,
            workspace_id=access.workspace.id,
            search=search,
            include_archived=include_archived,
            limit=limit,
            offset=offset,
        )
    ]


@router.post(
    "/organisations",
    response_model=OrganisationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a workspace-owned organisation",
)
def create_organisation(
    payload: OrganisationCreate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.ORGANISATIONS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> OrganisationResponse:
    try:
        organisation = intelligence.create_organisation(
            db,
            workspace_id=access.workspace.id,
            payload=payload,
            actor_user_id=access.membership.user_id,
        )
    except (DuplicateRecordError, RecordNotWritableError, ValueError) as exc:
        raise _service_error(exc) from exc
    except IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The organisation conflicts with an existing record",
        ) from exc
    return OrganisationResponse.model_validate(organisation)


@router.get(
    "/organisations/{organisation_id}",
    response_model=OrganisationResponse,
    summary="Get an organisation",
)
def read_organisation(
    organisation_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.ORGANISATIONS_READ)
    ),
    db: Session = Depends(get_db),
) -> OrganisationResponse:
    organisation = intelligence.get_organisation(
        db,
        workspace_id=access.workspace.id,
        organisation_id=organisation_id,
    )
    if organisation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organisation not found",
        )
    return OrganisationResponse.model_validate(organisation)


@router.get(
    "/organisations/{organisation_id}/duplicate-candidates",
    response_model=OrganisationDuplicateReviewResponse,
    summary="Inspect possible duplicate organisations without merging",
)
def read_organisation_duplicate_candidates(
    organisation_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.ORGANISATIONS_READ)
    ),
    db: Session = Depends(get_db),
) -> OrganisationDuplicateReviewResponse:
    organisation = intelligence.get_organisation(
        db,
        workspace_id=access.workspace.id,
        organisation_id=organisation_id,
    )
    if organisation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organisation not found",
        )
    candidates = find_organisation_duplicates(
        db,
        workspace_id=access.workspace.id,
        legal_name=organisation.name,
        country=organisation.country,
        jurisdiction=organisation.registration_jurisdiction,
        registration_number=organisation.registration_number,
        website_url=organisation.website_url,
        exclude_id=organisation.id,
    )
    return OrganisationDuplicateReviewResponse(
        organisation_id=organisation.id,
        name=organisation.name,
        candidates=[
            DuplicateCandidateResponse(
                organisation_id=candidate.organisation.id,
                name=candidate.organisation.name,
                country=candidate.organisation.country,
                city=candidate.organisation.city,
                registration_number=candidate.organisation.registration_number,
                registration_jurisdiction=(
                    candidate.organisation.registration_jurisdiction
                ),
                website_url=candidate.organisation.website_url,
                match_basis=candidate.match_basis,
                confidence=candidate.confidence,
                reason=describe_match_basis(candidate.match_basis),
                existing_lead_id=candidate.existing_lead_id,
            )
            for candidate in candidates
        ],
    )


@router.patch(
    "/organisations/{organisation_id}",
    response_model=OrganisationResponse,
    summary="Update a workspace-owned organisation",
)
def update_organisation(
    organisation_id: uuid.UUID,
    payload: OrganisationUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.ORGANISATIONS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> OrganisationResponse:
    organisation = intelligence.get_organisation(
        db,
        workspace_id=access.workspace.id,
        organisation_id=organisation_id,
    )
    if organisation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organisation not found",
        )
    try:
        updated = intelligence.update_organisation(
            db,
            workspace_id=access.workspace.id,
            organisation=organisation,
            payload=payload,
            actor_user_id=access.membership.user_id,
        )
    except (RecordNotWritableError, ValueError) as exc:
        raise _service_error(exc) from exc
    except IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The organisation conflicts with an existing record",
        ) from exc
    return OrganisationResponse.model_validate(updated)


# ---------------------------------------------------------------------------
# Contacts
# ---------------------------------------------------------------------------


@router.get(
    "/contacts",
    response_model=list[ContactResponse],
    summary="List contacts visible to the workspace",
)
def read_contacts(
    response: Response,
    search: str | None = Query(default=None, max_length=200),
    organisation_id: uuid.UUID | None = Query(default=None),
    title: str | None = Query(default=None, max_length=200),
    department: str | None = Query(default=None, max_length=150),
    seniority: str | None = Query(default=None, max_length=100),
    has_email: bool | None = Query(default=None),
    email_verification_status: EmailVerificationStatus | None = Query(default=None),
    employment_status: EmploymentStatus | None = Query(default=None),
    include_archived: bool = False,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONTACTS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[ContactResponse]:
    contacts = intelligence.list_contacts(
        db,
        workspace_id=access.workspace.id,
        search=search,
        include_archived=include_archived,
        organisation_id=organisation_id,
        title=title,
        department=department,
        seniority=seniority,
        has_email=has_email,
        email_verification_status=email_verification_status,
        employment_status=employment_status,
        limit=limit,
        offset=offset,
    )
    total = intelligence.count_contacts(
        db,
        workspace_id=access.workspace.id,
        search=search,
        include_archived=include_archived,
        organisation_id=organisation_id,
        title=title,
        department=department,
        seniority=seniority,
        has_email=has_email,
        email_verification_status=email_verification_status,
        employment_status=employment_status,
    )
    current_employments = intelligence.current_employments_for_contacts(
        db,
        workspace_id=access.workspace.id,
        contact_ids=[contact.id for contact in contacts],
    )
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Limit"] = str(limit)
    response.headers["X-Offset"] = str(offset)
    return [
        _contact_response(contact, current_employments.get(contact.id))
        for contact in contacts
    ]


@router.post(
    "/contacts",
    response_model=ContactResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a workspace-owned contact",
)
def create_contact(
    payload: ContactCreate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONTACTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> ContactResponse:
    try:
        contact = intelligence.create_contact(
            db,
            workspace_id=access.workspace.id,
            payload=payload,
            actor_user_id=access.membership.user_id,
        )
    except (DuplicateRecordError, RecordNotWritableError, ValueError) as exc:
        raise _service_error(exc) from exc
    except IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The contact conflicts with an existing record",
        ) from exc
    return _contact_response(contact, None)


@router.get(
    "/contacts/{contact_id}",
    response_model=ContactResponse,
    summary="Get a contact",
)
def read_contact(
    contact_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONTACTS_READ)
    ),
    db: Session = Depends(get_db),
) -> ContactResponse:
    contact = intelligence.get_contact(
        db,
        workspace_id=access.workspace.id,
        contact_id=contact_id,
    )
    if contact is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contact not found",
        )
    current_employment = intelligence.get_current_employment(
        db,
        workspace_id=access.workspace.id,
        contact_id=contact.id,
    )
    return _contact_response(contact, current_employment)


@router.patch(
    "/contacts/{contact_id}",
    response_model=ContactResponse,
    summary="Update a workspace-owned contact",
)
def update_contact(
    contact_id: uuid.UUID,
    payload: ContactUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONTACTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> ContactResponse:
    contact = intelligence.get_contact(
        db,
        workspace_id=access.workspace.id,
        contact_id=contact_id,
    )
    if contact is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contact not found",
        )
    try:
        updated = intelligence.update_contact(
            db,
            workspace_id=access.workspace.id,
            contact=contact,
            payload=payload,
            actor_user_id=access.membership.user_id,
        )
    except (RecordNotWritableError, ValueError) as exc:
        raise _service_error(exc) from exc
    except IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The contact conflicts with an existing record",
        ) from exc
    current_employment = intelligence.get_current_employment(
        db,
        workspace_id=access.workspace.id,
        contact_id=updated.id,
    )
    return _contact_response(updated, current_employment)


@router.get(
    "/contacts/{contact_id}/employments",
    response_model=list[EmploymentResponse],
    summary="List a contact's employment relationships",
)
def read_employments(
    contact_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONTACTS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[EmploymentResponse]:
    contact = intelligence.get_contact(
        db,
        workspace_id=access.workspace.id,
        contact_id=contact_id,
    )
    if contact is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contact not found",
        )
    return [
        EmploymentResponse.model_validate(employment)
        for employment in intelligence.list_employments(
            db,
            workspace_id=access.workspace.id,
            contact_id=contact_id,
        )
    ]


@router.post(
    "/contacts/{contact_id}/employments",
    response_model=EmploymentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a contact employment relationship",
)
def create_employment(
    contact_id: uuid.UUID,
    payload: EmploymentCreate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONTACTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> EmploymentResponse:
    contact = intelligence.get_contact(
        db,
        workspace_id=access.workspace.id,
        contact_id=contact_id,
    )
    if contact is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contact not found",
        )
    try:
        employment = intelligence.create_employment(
            db,
            workspace_id=access.workspace.id,
            contact=contact,
            payload=payload,
            actor_user_id=access.membership.user_id,
        )
    except (EmploymentConflictError, RecordNotWritableError, ValueError) as exc:
        raise _service_error(exc) from exc
    except IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This contact already has a current employment record",
        ) from exc
    return EmploymentResponse.model_validate(employment)


@router.patch(
    "/employments/{employment_id}",
    response_model=EmploymentResponse,
    summary="Update a contact employment relationship",
)
def update_employment(
    employment_id: uuid.UUID,
    payload: EmploymentUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONTACTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> EmploymentResponse:
    employment = intelligence.get_employment(
        db,
        workspace_id=access.workspace.id,
        employment_id=employment_id,
    )
    if employment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Employment record not found",
        )
    try:
        updated = intelligence.update_employment(
            db,
            workspace_id=access.workspace.id,
            employment=employment,
            payload=payload,
            actor_user_id=access.membership.user_id,
        )
    except (EmploymentConflictError, RecordNotWritableError, ValueError) as exc:
        raise _service_error(exc) from exc
    except IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This contact already has a current employment record",
        ) from exc
    return EmploymentResponse.model_validate(updated)


# ---------------------------------------------------------------------------
# Data sources and provenance
# ---------------------------------------------------------------------------


@router.get(
    "/data-sources",
    response_model=list[DataSourceResponse],
    summary="List data sources visible to the workspace",
)
def read_data_sources(
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SOURCES_READ)
    ),
    db: Session = Depends(get_db),
) -> list[DataSourceResponse]:
    return [
        DataSourceResponse.model_validate(source)
        for source in intelligence.list_data_sources(
            db,
            workspace_id=access.workspace.id,
            limit=limit,
            offset=offset,
        )
    ]


@router.post(
    "/data-sources",
    response_model=DataSourceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a permitted data source",
)
def create_data_source(
    payload: DataSourceCreate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SOURCES_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> DataSourceResponse:
    try:
        source = intelligence.create_data_source(
            db,
            workspace_id=access.workspace.id,
            payload=payload,
            actor_user_id=access.membership.user_id,
        )
    except (RecordNotWritableError, ValueError) as exc:
        raise _service_error(exc) from exc
    return DataSourceResponse.model_validate(source)


@router.patch(
    "/data-sources/{source_id}",
    response_model=DataSourceResponse,
    summary="Update or disable a data source",
)
def update_data_source(
    source_id: uuid.UUID,
    payload: DataSourceUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SOURCES_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> DataSourceResponse:
    source = intelligence.get_data_source(
        db,
        workspace_id=access.workspace.id,
        source_id=source_id,
    )
    if source is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Data source not found",
        )
    try:
        updated = intelligence.update_data_source(
            db,
            workspace_id=access.workspace.id,
            source=source,
            payload=payload,
            actor_user_id=access.membership.user_id,
        )
    except (RecordNotWritableError, ValueError) as exc:
        raise _service_error(exc) from exc
    return DataSourceResponse.model_validate(updated)


@router.get(
    "/source-observations",
    response_model=list[SourceObservationResponse],
    summary="List source observations for an entity",
)
def read_source_observations(
    response: Response,
    entity_type: str | None = Query(default=None, max_length=30),
    organisation_id: uuid.UUID | None = None,
    contact_id: uuid.UUID | None = None,
    contact_organisation_id: uuid.UUID | None = None,
    include_employment: bool = False,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SOURCES_READ)
    ),
    db: Session = Depends(get_db),
) -> list[SourceObservationResponse]:
    try:
        observations = intelligence.list_source_observations(
            db,
            workspace_id=access.workspace.id,
            entity_type=entity_type,
            organisation_id=organisation_id,
            contact_id=contact_id,
            contact_organisation_id=contact_organisation_id,
            include_employment=include_employment,
            limit=limit,
            offset=offset,
        )
        total = intelligence.count_source_observations(
            db,
            workspace_id=access.workspace.id,
            entity_type=entity_type,
            organisation_id=organisation_id,
            contact_id=contact_id,
            contact_organisation_id=contact_organisation_id,
            include_employment=include_employment,
        )
    except ValueError as exc:
        raise _service_error(exc) from exc
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Limit"] = str(limit)
    response.headers["X-Offset"] = str(offset)
    return [
        SourceObservationResponse.model_validate(observation)
        for observation in observations
    ]


@router.post(
    "/source-observations",
    response_model=SourceObservationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Record a source observation without overwriting source values",
)
def create_source_observation(
    payload: SourceObservationCreate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SOURCES_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> SourceObservationResponse:
    try:
        observation = intelligence.create_source_observation(
            db,
            workspace_id=access.workspace.id,
            payload=payload,
            actor_user_id=access.membership.user_id,
        )
    except (RecordNotWritableError, ValueError) as exc:
        raise _service_error(exc) from exc
    return SourceObservationResponse.model_validate(observation)


@router.patch(
    "/source-observations/{observation_id}",
    response_model=SourceObservationResponse,
    summary="Update verification information on an observation",
)
def update_source_observation(
    observation_id: uuid.UUID,
    payload: SourceObservationUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SOURCES_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> SourceObservationResponse:
    observation = intelligence.get_source_observation(
        db,
        workspace_id=access.workspace.id,
        observation_id=observation_id,
    )
    if observation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Source observation not found",
        )
    try:
        updated = intelligence.update_source_observation(
            db,
            workspace_id=access.workspace.id,
            observation=observation,
            payload=payload,
        )
    except RecordNotWritableError as exc:
        raise _service_error(exc) from exc
    return SourceObservationResponse.model_validate(updated)
