import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth.dependencies import WorkspaceAccess, require_workspace_permission
from app.auth.permissions import Permission
from app.db.session import get_db
from app.schemas.business import (
    BusinessProfileResponse,
    BusinessProfileUpdate,
    ICPResponse,
    ICPUpdate,
    ServiceCreate,
    ServiceResponse,
    ServiceUpdate,
)
from app.services.business import (
    create_service,
    get_business_profile,
    get_primary_icp,
    get_service,
    list_services,
    update_service,
    upsert_business_profile,
    upsert_primary_icp,
)

router = APIRouter(prefix="/workspaces/{workspace_id}", tags=["business-setup"])


@router.get(
    "/business-profile",
    response_model=BusinessProfileResponse,
    summary="Get the workspace business profile",
)
def read_business_profile(
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.BUSINESS_PROFILE_READ)
    ),
    db: Session = Depends(get_db),
) -> BusinessProfileResponse:
    profile = get_business_profile(db, access.workspace.id)
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Business profile is not configured",
        )
    return BusinessProfileResponse.model_validate(profile)


@router.put(
    "/business-profile",
    response_model=BusinessProfileResponse,
    summary="Create or update the workspace business profile",
)
def save_business_profile(
    payload: BusinessProfileUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.BUSINESS_PROFILE_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> BusinessProfileResponse:
    profile = upsert_business_profile(
        db,
        workspace_id=access.workspace.id,
        payload=payload,
    )
    return BusinessProfileResponse.model_validate(profile)


@router.get(
    "/services",
    response_model=list[ServiceResponse],
    summary="List workspace services",
)
def read_services(
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SERVICES_READ)
    ),
    db: Session = Depends(get_db),
) -> list[ServiceResponse]:
    return [
        ServiceResponse.model_validate(service)
        for service in list_services(db, access.workspace.id)
    ]


@router.post(
    "/services",
    response_model=ServiceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a workspace service",
)
def create_workspace_service(
    payload: ServiceCreate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SERVICES_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> ServiceResponse:
    service = create_service(
        db,
        workspace_id=access.workspace.id,
        payload=payload,
    )
    return ServiceResponse.model_validate(service)


@router.get(
    "/services/{service_id}",
    response_model=ServiceResponse,
    summary="Get a workspace service",
)
def read_workspace_service(
    service_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SERVICES_READ)
    ),
    db: Session = Depends(get_db),
) -> ServiceResponse:
    service = get_service(
        db,
        workspace_id=access.workspace.id,
        service_id=service_id,
    )
    if service is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Service not found",
        )
    return ServiceResponse.model_validate(service)


@router.patch(
    "/services/{service_id}",
    response_model=ServiceResponse,
    summary="Update or deactivate a workspace service",
)
def update_workspace_service(
    service_id: uuid.UUID,
    payload: ServiceUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SERVICES_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> ServiceResponse:
    service = get_service(
        db,
        workspace_id=access.workspace.id,
        service_id=service_id,
    )
    if service is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Service not found",
        )

    try:
        updated = update_service(db, service=service, payload=payload)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    return ServiceResponse.model_validate(updated)


@router.get(
    "/icp",
    response_model=ICPResponse,
    summary="Get the primary ICP",
)
def read_icp(
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.ICP_READ)
    ),
    db: Session = Depends(get_db),
) -> ICPResponse:
    icp = get_primary_icp(db, access.workspace.id)
    if icp is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="ICP is not configured",
        )
    return ICPResponse.model_validate(icp)


@router.put(
    "/icp",
    response_model=ICPResponse,
    summary="Create or update the primary ICP",
)
def save_icp(
    payload: ICPUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.ICP_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> ICPResponse:
    icp = upsert_primary_icp(
        db,
        workspace_id=access.workspace.id,
        payload=payload,
    )
    return ICPResponse.model_validate(icp)
