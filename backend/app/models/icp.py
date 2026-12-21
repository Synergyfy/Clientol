import uuid
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.workspace import Workspace


class ICPProfile(Base):
    __tablename__ = "icp_profiles"
    __table_args__ = (
        CheckConstraint(
            "target_revenue_min IS NULL OR target_revenue_min >= 0",
            name="target_revenue_min_nonnegative",
        ),
        CheckConstraint(
            "target_revenue_max IS NULL OR target_revenue_max >= 0",
            name="target_revenue_max_nonnegative",
        ),
        CheckConstraint(
            "target_revenue_min IS NULL OR target_revenue_max IS NULL "
            "OR target_revenue_max >= target_revenue_min",
            name="target_revenue_range_valid",
        ),
        CheckConstraint(
            "min_customer_budget IS NULL OR min_customer_budget >= 0",
            name="min_customer_budget_nonnegative",
        ),
        CheckConstraint(
            "max_customer_budget IS NULL OR max_customer_budget >= 0",
            name="max_customer_budget_nonnegative",
        ),
        CheckConstraint(
            "min_customer_budget IS NULL OR max_customer_budget IS NULL "
            "OR max_customer_budget >= min_customer_budget",
            name="customer_budget_range_valid",
        ),
        CheckConstraint(
            "desired_qualified_prospects IS NULL OR desired_qualified_prospects >= 0",
            name="desired_qualified_prospects_nonnegative",
        ),
        CheckConstraint(
            "desired_new_opportunities IS NULL OR desired_new_opportunities >= 0",
            name="desired_new_opportunities_nonnegative",
        ),
        CheckConstraint("schema_version >= 1", name="schema_version_positive"),
        Index("ix_icp_profiles_workspace_id", "workspace_id"),
        Index(
            "uq_icp_profiles_workspace_primary",
            "workspace_id",
            unique=True,
            postgresql_where=text("is_primary"),
        ),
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
    name: Mapped[str] = mapped_column(
        String(200),
        nullable=False,
        default="Primary ICP",
        server_default="Primary ICP",
    )
    is_primary: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    schema_version: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=1,
        server_default="1",
    )

    target_industries: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    target_countries: Mapped[list[str]] = mapped_column(
        ARRAY(String(2)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    target_regions: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    company_size_ranges: Mapped[list[str]] = mapped_column(
        ARRAY(String(20)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    company_types: Mapped[list[str]] = mapped_column(
        ARRAY(String(50)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    target_revenue_min: Mapped[Decimal | None] = mapped_column(Numeric(16, 2), nullable=True)
    target_revenue_max: Mapped[Decimal | None] = mapped_column(Numeric(16, 2), nullable=True)
    target_revenue_currency: Mapped[str] = mapped_column(
        String(3), nullable=False, default="USD", server_default="USD"
    )

    target_job_titles: Mapped[list[str]] = mapped_column(
        ARRAY(String(200)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    target_departments: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    target_seniority_levels: Mapped[list[str]] = mapped_column(
        ARRAY(String(50)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    buyer_characteristics: Mapped[list[str]] = mapped_column(
        ARRAY(String(200)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )

    intent_signals: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )

    preferred_engagement_types: Mapped[list[str]] = mapped_column(
        ARRAY(String(50)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    min_customer_budget: Mapped[Decimal | None] = mapped_column(Numeric(16, 2), nullable=True)
    max_customer_budget: Mapped[Decimal | None] = mapped_column(Numeric(16, 2), nullable=True)
    budget_currency: Mapped[str] = mapped_column(
        String(3), nullable=False, default="USD", server_default="USD"
    )
    project_preferences: Mapped[str | None] = mapped_column(Text, nullable=True)

    excluded_industries: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    excluded_countries: Mapped[list[str]] = mapped_column(
        ARRAY(String(2)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    excluded_regions: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    excluded_company_types: Mapped[list[str]] = mapped_column(
        ARRAY(String(50)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    excluded_company_size_ranges: Mapped[list[str]] = mapped_column(
        ARRAY(String(20)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    other_exclusions: Mapped[list[str]] = mapped_column(
        ARRAY(String(200)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )

    desired_qualified_prospects: Mapped[int | None] = mapped_column(Integer, nullable=True)
    desired_new_opportunities: Mapped[int | None] = mapped_column(Integer, nullable=True)
    preferred_acquisition_markets: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
    )
    acquisition_preferences: Mapped[list[str]] = mapped_column(
        ARRAY(String(200)), nullable=False, default=list, server_default=text("'{}'::varchar[]")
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

    workspace: Mapped["Workspace"] = relationship(back_populates="icp_profiles")
