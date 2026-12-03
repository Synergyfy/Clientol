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


class AuditEventType(str, Enum):
    USER_IDENTITY_LINKED = "user_identity_linked"
    WORKSPACE_CREATED = "workspace_created"
    MEMBERSHIP_CREATED = "membership_created"
    MEMBERSHIP_ROLE_CHANGED = "membership_role_changed"
    MEMBERSHIP_SUSPENDED = "membership_suspended"
    WORKSPACE_SUSPENDED = "workspace_suspended"


def enum_values(enum_class: type[Enum]) -> list[str]:
    return [member.value for member in enum_class]
