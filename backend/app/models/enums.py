from enum import Enum


class UserStatus(str, Enum):
    ACTIVE = "active"
    SUSPENDED = "suspended"
    DEACTIVATED = "deactivated"


class WorkspaceStatus(str, Enum):
    ACTIVE = "active"
    SUSPENDED = "suspended"


class MembershipStatus(str, Enum):
    ACTIVE = "active"
    INVITED = "invited"
    SUSPENDED = "suspended"


class WorkspaceRole(str, Enum):
    OWNER = "owner"
    ADMIN = "admin"
    CAMPAIGN_MANAGER = "campaign_manager"
    SALES_REPRESENTATIVE = "sales_representative"
    ANALYST = "analyst"
    VIEWER = "viewer"


class BusinessType(str, Enum):
    INDEPENDENT_PROFESSIONAL = "independent_professional"
    FREELANCER = "freelancer"
    CONSULTANT = "consultant"
    AGENCY = "agency"
    SME = "sme"
    ENTERPRISE = "enterprise"
    OTHER = "other"


class ServiceDeliveryModel(str, Enum):
    REMOTE = "remote"
    ON_SITE = "on_site"
    HYBRID = "hybrid"
    NOT_SPECIFIED = "not_specified"


class ServiceEngagementType(str, Enum):
    PROJECT = "project"
    RETAINER = "retainer"
    HOURLY = "hourly"
    CONTRACT = "contract"
    PRODUCT_SUBSCRIPTION = "product_subscription"
    OTHER = "other"


class OrganisationType(str, Enum):
    STARTUP = "startup"
    SME = "sme"
    ENTERPRISE = "enterprise"
    AGENCY = "agency"
    NONPROFIT = "nonprofit"
    OTHER = "other"


class EmploymentStatus(str, Enum):
    CURRENT = "current"
    FORMER = "former"
    UNKNOWN = "unknown"


class EmailVerificationStatus(str, Enum):
    UNKNOWN = "unknown"
    UNVERIFIED = "unverified"
    VERIFIED = "verified"
    RISKY = "risky"
    INVALID = "invalid"


class SourceType(str, Enum):
    OFFICIAL_API = "official_api"
    LICENSED_PROVIDER = "licensed_provider"
    APPROVED_PUBLIC_DIRECTORY = "approved_public_directory"
    CUSTOMER_INTEGRATION = "customer_integration"
    CUSTOMER_IMPORT = "customer_import"
    MANUAL = "manual"
    OTHER = "other"


class SourceStatus(str, Enum):
    ACTIVE = "active"
    DISABLED = "disabled"


class SourceAccessMethod(str, Enum):
    API = "api"
    FILE_IMPORT = "file_import"
    MANUAL = "manual"
    INTEGRATION = "integration"
    OTHER = "other"


class ConfidenceLevel(str, Enum):
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"
    UNKNOWN = "unknown"


class LeadStatus(str, Enum):
    NEW = "new"
    RESEARCHING = "researching"
    QUALIFIED = "qualified"
    UNQUALIFIED = "unqualified"
    CONTACTED = "contacted"
    ENGAGED = "engaged"
    CONVERTED = "converted"
    ARCHIVED = "archived"


class QualificationStatus(str, Enum):
    UNREVIEWED = "unreviewed"
    QUALIFIED = "qualified"
    UNQUALIFIED = "unqualified"
    NEEDS_REVIEW = "needs_review"


class LeadPriority(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class QualificationMethod(str, Enum):
    MANUAL = "manual"
    RULE_BASED = "rule_based"
    AI_ASSISTED = "ai_assisted"


class AuditEventType(str, Enum):
    USER_IDENTITY_LINKED = "user_identity_linked"
    WORKSPACE_CREATED = "workspace_created"
    MEMBERSHIP_CREATED = "membership_created"
    MEMBERSHIP_ROLE_CHANGED = "membership_role_changed"
    MEMBERSHIP_SUSPENDED = "membership_suspended"
    WORKSPACE_SUSPENDED = "workspace_suspended"
    ORGANISATION_CREATED = "organisation_created"
    ORGANISATION_UPDATED = "organisation_updated"
    CONTACT_CREATED = "contact_created"
    CONTACT_UPDATED = "contact_updated"
    EMPLOYMENT_CREATED = "employment_created"
    EMPLOYMENT_UPDATED = "employment_updated"
    LEAD_CREATED = "lead_created"
    LEAD_UPDATED = "lead_updated"
    LEAD_QUALIFIED = "lead_qualified"
    DATA_SOURCE_CREATED = "data_source_created"
    DATA_SOURCE_UPDATED = "data_source_updated"
    SOURCE_OBSERVATION_CREATED = "source_observation_created"


def enum_values(enum_class: type[Enum]) -> list[str]:
    return [member.value for member in enum_class]
