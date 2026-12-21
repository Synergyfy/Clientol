import re
import uuid
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.business import BusinessProfile, Service
from app.models.icp import ICPProfile
from app.schemas.business import (
    BusinessProfileUpdate,
    ICPUpdate,
    ServiceCreate,
    ServiceUpdate,
)

_CURRENCY_RE = re.compile(r"^[A-Z]{3}$")
_NON_NULLABLE_SERVICE_FIELDS = {
    "name",
    "categories",
    "delivery_model",
    "coverage_regions",
    "engagement_type",
    "currency",
    "is_active",
}


def get_business_profile(db: Session, workspace_id: uuid.UUID) -> BusinessProfile | None:
    return db.scalar(
        select(BusinessProfile).where(BusinessProfile.workspace_id == workspace_id)
    )


def upsert_business_profile(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: BusinessProfileUpdate,
) -> BusinessProfile:
    profile = get_business_profile(db, workspace_id)
    values = payload.model_dump()
    if profile is None:
        profile = BusinessProfile(workspace_id=workspace_id, **values)
        db.add(profile)
    else:
        for key, value in values.items():
            setattr(profile, key, value)

    try:
        db.commit()
    except IntegrityError:
        # A concurrent first save can win the unique workspace constraint.
        db.rollback()
        profile = get_business_profile(db, workspace_id)
        if profile is None:
            raise
        for key, value in values.items():
            setattr(profile, key, value)
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(profile)
    return profile


def list_services(db: Session, workspace_id: uuid.UUID) -> list[Service]:
    return list(
        db.scalars(
            select(Service)
            .where(Service.workspace_id == workspace_id)
            .order_by(Service.is_active.desc(), Service.created_at.desc())
        ).all()
    )


def get_service(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    service_id: uuid.UUID,
) -> Service | None:
    return db.scalar(
        select(Service).where(
            Service.id == service_id,
            Service.workspace_id == workspace_id,
        )
    )


def _validate_service_pricing(
    *,
    min_price: Decimal | None,
    max_price: Decimal | None,
    currency: str,
) -> None:
    if min_price is not None and min_price < 0:
        raise ValueError("Minimum price cannot be negative")
    if max_price is not None and max_price < 0:
        raise ValueError("Maximum price cannot be negative")
    if min_price is not None and max_price is not None and max_price < min_price:
        raise ValueError("Maximum price must be greater than or equal to minimum price")
    if not _CURRENCY_RE.fullmatch(currency):
        raise ValueError("Currency must be a three-letter ISO 4217 code")


def create_service(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: ServiceCreate,
) -> Service:
    values = payload.model_dump()
    _validate_service_pricing(
        min_price=values.get("min_price"),
        max_price=values.get("max_price"),
        currency=values["currency"],
    )
    service = Service(workspace_id=workspace_id, **values)
    db.add(service)
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(service)
    return service


def update_service(
    db: Session,
    *,
    service: Service,
    payload: ServiceUpdate,
) -> Service:
    updates = payload.model_dump(exclude_unset=True)
    for key in _NON_NULLABLE_SERVICE_FIELDS:
        if key in updates and updates[key] is None:
            raise ValueError(f"{key.replace('_', ' ').title()} cannot be empty")

    for key, value in updates.items():
        setattr(service, key, value)

    _validate_service_pricing(
        min_price=service.min_price,
        max_price=service.max_price,
        currency=service.currency,
    )

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(service)
    return service


def get_primary_icp(db: Session, workspace_id: uuid.UUID) -> ICPProfile | None:
    return db.scalar(
        select(ICPProfile).where(
            ICPProfile.workspace_id == workspace_id,
            ICPProfile.is_primary.is_(True),
        )
    )


def upsert_primary_icp(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: ICPUpdate,
) -> ICPProfile:
    icp = get_primary_icp(db, workspace_id)
    values = payload.model_dump()
    if icp is None:
        icp = ICPProfile(
            workspace_id=workspace_id,
            is_primary=True,
            schema_version=1,
            **values,
        )
        db.add(icp)
    else:
        for key, value in values.items():
            setattr(icp, key, value)

    try:
        db.commit()
    except IntegrityError:
        # Concurrent primary-ICP creation: reload and update the winner.
        db.rollback()
        icp = get_primary_icp(db, workspace_id)
        if icp is None:
            raise
        for key, value in values.items():
            setattr(icp, key, value)
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(icp)
    return icp
