import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.dependencies import WorkspaceAccess, require_workspace_permission
from app.auth.permissions import Permission
from app.db.session import get_db
from app.schemas.intelligence import (
    ContactCreate,
    ContactResponse,
    ContactUpdate,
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
    search: str | None = Query(default=None, max_length=200),
    include_archived: bool = False,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONTACTS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[ContactResponse]:
    return [
        ContactResponse.model_validate(contact)
        for contact in intelligence.list_contacts(
            db,
            workspace_id=access.workspace.id,
            search=search,
            include_archived=include_archived,
            limit=limit,
            offset=offset,
        )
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
    return ContactResponse.model_validate(contact)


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
    return ContactResponse.model_validate(contact)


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
    return ContactResponse.model_validate(updated)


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
    source = intelligence.create_data_source(
        db,
        workspace_id=access.workspace.id,
        payload=payload,
        actor_user_id=access.membership.user_id,
    )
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
    except RecordNotWritableError as exc:
        raise _service_error(exc) from exc
    return DataSourceResponse.model_validate(updated)


@router.get(
    "/source-observations",
    response_model=list[SourceObservationResponse],
    summary="List source observations for an entity",
)
def read_source_observations(
    entity_type: str | None = Query(default=None, max_length=30),
    organisation_id: uuid.UUID | None = None,
    contact_id: uuid.UUID | None = None,
    contact_organisation_id: uuid.UUID | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SOURCES_READ)
    ),
    db: Session = Depends(get_db),
) -> list[SourceObservationResponse]:
    return [
        SourceObservationResponse.model_validate(observation)
        for observation in intelligence.list_source_observations(
            db,
            workspace_id=access.workspace.id,
            entity_type=entity_type,
            organisation_id=organisation_id,
            contact_id=contact_id,
            contact_organisation_id=contact_organisation_id,
            limit=limit,
            offset=offset,
        )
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
