import uuid
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    BusinessType,
    ServiceDeliveryModel,
    ServiceEngagementType,
    enum_values,
)

if TYPE_CHECKING:
    from app.models.workspace import Workspace


class BusinessProfile(Base):
    __tablename__ = "business_profiles"
    __table_args__ = (
        UniqueConstraint("workspace_id", name="uq_business_profiles_workspace_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="RESTRICT"),
        nullable=False,
    )
    display_name: Mapped[str] = mapped_column(String(200), nullable=False)
    trading_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    business_type: Mapped[BusinessType] = mapped_column(
        Enum(
            BusinessType,
            name="business_type",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=40,
        ),
        nullable=False,
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    website_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    primary_country: Mapped[str] = mapped_column(String(2), nullable=False)
    operating_timezone: Mapped[str] = mapped_column(String(64), nullable=False)
    primary_email: Mapped[str | None] = mapped_column(String(320), nullable=True)
    logo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    workspace: Mapped["Workspace"] = relationship(back_populates="business_profile")


class Service(Base):
    __tablename__ = "services"
    __table_args__ = (
        CheckConstraint(
            "min_price IS NULL OR min_price >= 0",
            name="min_price_nonnegative",
        ),
        CheckConstraint(
            "max_price IS NULL OR max_price >= 0",
            name="max_price_nonnegative",
        ),
        CheckConstraint(
            "min_price IS NULL OR max_price IS NULL OR max_price >= min_price",
            name="price_range_valid",
        ),
        Index("ix_services_workspace_id", "workspace_id"),
        Index("ix_services_workspace_active", "workspace_id", "is_active"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="RESTRICT"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    categories: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)),
        nullable=False,
        default=list,
        server_default=text("'{}'::varchar[]"),
    )
    delivery_model: Mapped[ServiceDeliveryModel] = mapped_column(
        Enum(
            ServiceDeliveryModel,
            name="service_delivery_model",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=30,
        ),
        nullable=False,
        default=ServiceDeliveryModel.NOT_SPECIFIED,
        server_default=ServiceDeliveryModel.NOT_SPECIFIED.value,
    )
    coverage_regions: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)),
        nullable=False,
        default=list,
        server_default=text("'{}'::varchar[]"),
    )
    engagement_type: Mapped[ServiceEngagementType] = mapped_column(
        Enum(
            ServiceEngagementType,
            name="service_engagement_type",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=30,
        ),
        nullable=False,
        default=ServiceEngagementType.PROJECT,
        server_default=ServiceEngagementType.PROJECT.value,
    )
    min_price: Mapped[Decimal | None] = mapped_column(
        Numeric(14, 2),
        nullable=True,
    )
    max_price: Mapped[Decimal | None] = mapped_column(
        Numeric(14, 2),
        nullable=True,
    )
    currency: Mapped[str] = mapped_column(
        String(3),
        nullable=False,
        default="USD",
        server_default="USD",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    workspace: Mapped["Workspace"] = relationship(back_populates="services")
