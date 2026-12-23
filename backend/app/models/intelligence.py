import uuid
from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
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
    ConfidenceLevel,
    EmailVerificationStatus,
    EmploymentStatus,
    LegalEntityStatus,
    OrganisationType,
    SourceAccessMethod,
    SourceLicenceStatus,
    SourceStatus,
    SourceType,
    enum_values,
)

if TYPE_CHECKING:
    from app.models.lead import WorkspaceLead
    from app.models.workspace import Workspace


class Organisation(Base):
    """A company or other business organisation.

    ``owner_workspace_id`` is NULL for shared/global records and set for
    workspace-private records. A global record is never written through a
    workspace endpoint; workspace-created records stay private to that
    workspace until a dedicated sharing process exists.
    """

    __tablename__ = "organisations"
    __table_args__ = (
        CheckConstraint(
            "employee_count IS NULL OR employee_count >= 0",
            name="employee_count_nonnegative",
        ),
        CheckConstraint(
            "country IS NULL OR char_length(country) = 2",
            name="country_two_letters",
        ),
        Index("ix_organisations_owner_name", "owner_workspace_id", "normalized_name"),
        Index(
            "ix_organisations_owner_domain",
            "owner_workspace_id",
            "normalized_domain",
        ),
        Index("ix_organisations_owner_country", "owner_workspace_id", "country"),
        Index("ix_organisations_lei", "lei"),
        Index("ix_organisations_normalized_name", "normalized_name"),
        Index("ix_organisations_country_industry", "country", "industry"),
        Index(
            "uq_organisations_global_lei",
            "lei",
            unique=True,
            postgresql_where=text(
                "owner_workspace_id IS NULL AND lei IS NOT NULL"
            ),
        ),
        Index(
            "uq_organisations_owner_lei",
            "owner_workspace_id",
            "lei",
            unique=True,
            postgresql_where=text(
                "owner_workspace_id IS NOT NULL AND lei IS NOT NULL"
            ),
        ),
        Index(
            "uq_organisations_owner_registration",
            "owner_workspace_id",
            "registration_jurisdiction",
            "registration_number",
            unique=True,
            postgresql_where=text(
                "registration_jurisdiction IS NOT NULL "
                "AND registration_number IS NOT NULL"
            ),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    owner_workspace_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="RESTRICT"),
        nullable=True,
    )
    name: Mapped[str] = mapped_column(String(300), nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(300), nullable=False)
    trading_name: Mapped[str | None] = mapped_column(String(300), nullable=True)
    website_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    normalized_domain: Mapped[str | None] = mapped_column(String(255), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    industry: Mapped[str | None] = mapped_column(String(150), nullable=True)
    sub_industry: Mapped[str | None] = mapped_column(String(150), nullable=True)
    organisation_type: Mapped[OrganisationType | None] = mapped_column(
        Enum(
            OrganisationType,
            name="organisation_type",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=30,
        ),
        nullable=True,
    )
    country: Mapped[str | None] = mapped_column(String(2), nullable=True)
    region: Mapped[str | None] = mapped_column(String(150), nullable=True)
    city: Mapped[str | None] = mapped_column(String(150), nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    company_size_range: Mapped[str | None] = mapped_column(String(20), nullable=True)
    employee_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    revenue_range: Mapped[str | None] = mapped_column(String(50), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    email: Mapped[str | None] = mapped_column(String(320), nullable=True)
    linkedin_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    lei: Mapped[str | None] = mapped_column(String(20), nullable=True)
    registration_authority: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
    )
    registration_number: Mapped[str | None] = mapped_column(String(100), nullable=True)
    registration_jurisdiction: Mapped[str | None] = mapped_column(
        String(10),
        nullable=True,
    )
    registration_status: Mapped[str | None] = mapped_column(String(50), nullable=True)
    legal_form: Mapped[str | None] = mapped_column(String(100), nullable=True)
    organisation_status: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
    )
    legal_entity_status: Mapped[LegalEntityStatus | None] = mapped_column(
        Enum(
            LegalEntityStatus,
            name="legal_entity_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=True,
    )
    first_observed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_observed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    archived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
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

    owner_workspace: Mapped["Workspace | None"] = relationship()
    employments: Mapped[list["ContactOrganisation"]] = relationship(
        back_populates="organisation",
        passive_deletes=True,
    )
    observations: Mapped[list["SourceObservation"]] = relationship(
        back_populates="organisation",
        passive_deletes=True,
    )
    leads: Mapped[list["WorkspaceLead"]] = relationship(
        back_populates="organisation",
        passive_deletes=True,
    )


class Contact(Base):
    """An individual professional contact.

    Contact records are deliberately separate from workspace leads so a global
    contact can be reused without exposing any workspace's private notes or
    qualification decisions.
    """

    __tablename__ = "contacts"
    __table_args__ = (
        CheckConstraint(
            "country IS NULL OR char_length(country) = 2",
            name="country_two_letters",
        ),
        UniqueConstraint(
            "owner_workspace_id",
            "normalized_profile_url",
            name="uq_contacts_owner_profile_url",
        ),
        Index("ix_contacts_owner_name", "owner_workspace_id", "normalized_name"),
        Index("ix_contacts_owner_email", "owner_workspace_id", "normalized_email"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    owner_workspace_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="RESTRICT"),
        nullable=True,
    )
    first_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    last_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    full_name: Mapped[str] = mapped_column(String(300), nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(300), nullable=False)
    title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    job_title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    department: Mapped[str | None] = mapped_column(String(150), nullable=True)
    seniority: Mapped[str | None] = mapped_column(String(100), nullable=True)
    email: Mapped[str | None] = mapped_column(String(320), nullable=True)
    normalized_email: Mapped[str | None] = mapped_column(String(320), nullable=True)
    email_verification_status: Mapped[EmailVerificationStatus] = mapped_column(
        Enum(
            EmailVerificationStatus,
            name="email_verification_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=EmailVerificationStatus.UNKNOWN,
        server_default=EmailVerificationStatus.UNKNOWN.value,
    )
    phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    profile_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    normalized_profile_url: Mapped[str | None] = mapped_column(
        String(500),
        nullable=True,
    )
    country: Mapped[str | None] = mapped_column(String(2), nullable=True)
    region: Mapped[str | None] = mapped_column(String(150), nullable=True)
    city: Mapped[str | None] = mapped_column(String(150), nullable=True)
    professional_status: Mapped[str | None] = mapped_column(String(100), nullable=True)
    first_observed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_observed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    archived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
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

    owner_workspace: Mapped["Workspace | None"] = relationship()
    employments: Mapped[list["ContactOrganisation"]] = relationship(
        back_populates="contact",
        passive_deletes=True,
    )
    observations: Mapped[list["SourceObservation"]] = relationship(
        back_populates="contact",
        passive_deletes=True,
    )
    leads: Mapped[list["WorkspaceLead"]] = relationship(
        back_populates="contact",
        passive_deletes=True,
    )


class ContactOrganisation(Base):
    """A professional employment relationship between a contact and an organisation."""

    __tablename__ = "contact_organisations"
    __table_args__ = (
        CheckConstraint(
            "end_date IS NULL OR start_date IS NULL OR end_date >= start_date",
            name="employment_dates_valid",
        ),
        Index(
            "uq_contact_organisations_contact_current",
            "contact_id",
            unique=True,
            postgresql_where=text("employment_status = 'current'"),
        ),
        Index(
            "ix_contact_organisations_org_status",
            "organisation_id",
            "employment_status",
        ),
        Index("ix_contact_organisations_contact_id", "contact_id"),
        Index(
            "ix_contact_organisations_owner_org",
            "owner_workspace_id",
            "organisation_id",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    owner_workspace_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="RESTRICT"),
        nullable=True,
    )
    contact_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("contacts.id", ondelete="RESTRICT"),
        nullable=False,
    )
    organisation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organisations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    job_title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    department: Mapped[str | None] = mapped_column(String(150), nullable=True)
    seniority: Mapped[str | None] = mapped_column(String(100), nullable=True)
    employment_status: Mapped[EmploymentStatus] = mapped_column(
        Enum(
            EmploymentStatus,
            name="employment_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=EmploymentStatus.UNKNOWN,
        server_default=EmploymentStatus.UNKNOWN.value,
    )
    start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    first_observed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_observed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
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

    contact: Mapped["Contact"] = relationship(back_populates="employments")
    organisation: Mapped["Organisation"] = relationship(back_populates="employments")
    observations: Mapped[list["SourceObservation"]] = relationship(
        back_populates="employment",
        passive_deletes=True,
    )


class DataSource(Base):
    """A permitted origin of externally sourced or customer-provided data."""

    __tablename__ = "data_sources"
    __table_args__ = (
        Index("ix_data_sources_owner_status", "owner_workspace_id", "status"),
        Index("ix_data_sources_type", "source_type"),
        Index(
            "ix_data_sources_licence_status",
            "licence_status",
            "status",
        ),
        Index("ix_data_sources_connector_key", "connector_key"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    owner_workspace_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="RESTRICT"),
        nullable=True,
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    source_type: Mapped[SourceType] = mapped_column(
        Enum(
            SourceType,
            name="source_type",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=40,
        ),
        nullable=False,
    )
    provider: Mapped[str | None] = mapped_column(String(200), nullable=True)
    documentation_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    status: Mapped[SourceStatus] = mapped_column(
        Enum(
            SourceStatus,
            name="source_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=SourceStatus.ACTIVE,
        server_default=SourceStatus.ACTIVE.value,
    )
    licence_status: Mapped[SourceLicenceStatus] = mapped_column(
        Enum(
            SourceLicenceStatus,
            name="source_licence_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=SourceLicenceStatus.PENDING_REVIEW,
        server_default=SourceLicenceStatus.PENDING_REVIEW.value,
    )
    commercial_use_allowed: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    permitted_fields: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)),
        nullable=False,
        default=list,
        server_default=text("'{}'::varchar[]"),
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    licence_reference: Mapped[str | None] = mapped_column(String(300), nullable=True)
    attribution_requirements: Mapped[str | None] = mapped_column(Text, nullable=True)
    retention_requirements: Mapped[str | None] = mapped_column(Text, nullable=True)
    rate_limit_notes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    access_method: Mapped[SourceAccessMethod] = mapped_column(
        Enum(
            SourceAccessMethod,
            name="source_access_method",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=30,
        ),
        nullable=False,
        default=SourceAccessMethod.MANUAL,
        server_default=SourceAccessMethod.MANUAL.value,
    )
    connector_key: Mapped[str | None] = mapped_column(String(100), nullable=True)
    last_reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    review_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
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

    owner_workspace: Mapped["Workspace | None"] = relationship()
    observations: Mapped[list["SourceObservation"]] = relationship(
        back_populates="data_source",
        passive_deletes=True,
    )


class SourceObservation(Base):
    """One retrieval of one source record or field value.

    Observations are append-only in normal use. Updating an observation is only
    allowed for verification timestamps and confidence, so conflicting values
    from different sources remain visible instead of being overwritten.
    """

    __tablename__ = "source_observations"
    __table_args__ = (
        CheckConstraint(
            "num_nonnulls(organisation_id, contact_id, contact_organisation_id) = 1",
            name="exactly_one_entity",
        ),
        CheckConstraint(
            "entity_type IN ('organisation', 'contact', 'employment')",
            name="entity_type_valid",
        ),
        Index(
            "ix_source_observations_org_retrieved",
            "organisation_id",
            "retrieved_at",
        ),
        Index(
            "ix_source_observations_contact_retrieved",
            "contact_id",
            "retrieved_at",
        ),
        Index(
            "ix_source_observations_source_record",
            "data_source_id",
            "source_record_id",
        ),
        Index(
            "ix_source_observations_owner_retrieved",
            "owner_workspace_id",
            "retrieved_at",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    owner_workspace_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="RESTRICT"),
        nullable=True,
    )
    data_source_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("data_sources.id", ondelete="RESTRICT"),
        nullable=False,
    )
    entity_type: Mapped[str] = mapped_column(String(30), nullable=False)
    organisation_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organisations.id", ondelete="RESTRICT"),
        nullable=True,
    )
    contact_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("contacts.id", ondelete="RESTRICT"),
        nullable=True,
    )
    contact_organisation_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("contact_organisations.id", ondelete="RESTRICT"),
        nullable=True,
    )
    source_record_id: Mapped[str | None] = mapped_column(String(300), nullable=True)
    record_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    access_method: Mapped[SourceAccessMethod] = mapped_column(
        Enum(
            SourceAccessMethod,
            name="source_access_method",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=30,
        ),
        nullable=False,
        default=SourceAccessMethod.MANUAL,
        server_default=SourceAccessMethod.MANUAL.value,
    )
    retrieved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    last_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    confidence: Mapped[ConfidenceLevel] = mapped_column(
        Enum(
            ConfidenceLevel,
            name="confidence_level",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=ConfidenceLevel.UNKNOWN,
        server_default=ConfidenceLevel.UNKNOWN.value,
    )
    field_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    field_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    attribution: Mapped[str | None] = mapped_column(String(500), nullable=True)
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

    owner_workspace: Mapped["Workspace | None"] = relationship()
    data_source: Mapped["DataSource"] = relationship(back_populates="observations")
    organisation: Mapped["Organisation | None"] = relationship(
        back_populates="observations"
    )
    contact: Mapped["Contact | None"] = relationship(back_populates="observations")
    employment: Mapped["ContactOrganisation | None"] = relationship(
        back_populates="observations"
    )


# Keep runtime imports at the bottom to avoid circular import problems.
from app.models.lead import WorkspaceLead  # noqa: E402,F401
from app.models.workspace import Workspace  # noqa: E402,F401
