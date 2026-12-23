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


class LegalEntityStatus(str, Enum):
    ACTIVE = "active"
    INACTIVE = "inactive"
    UNKNOWN = "unknown"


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


class SourceLicenceStatus(str, Enum):
    PENDING_REVIEW = "pending_review"
    APPROVED = "approved"
    RESTRICTED = "restricted"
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


class CampaignChannel(str, Enum):
    EMAIL = "email"


class CampaignStatus(str, Enum):
    DRAFT = "draft"
    IN_REVIEW = "in_review"
    APPROVED = "approved"
    SCHEDULED = "scheduled"
    ACTIVE = "active"
    PAUSED = "paused"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class CampaignRecipientStatus(str, Enum):
    PENDING_REVIEW = "pending_review"
    APPROVED = "approved"
    EXCLUDED = "excluded"
    QUEUED = "queued"
    SENT = "sent"
    FAILED = "failed"
    REPLIED = "replied"
    OPTED_OUT = "opted_out"


class CampaignMessageFormat(str, Enum):
    PLAIN_TEXT = "plain_text"
    HTML = "html"


class CampaignMessageStatus(str, Enum):
    DRAFT = "draft"
    READY = "ready"


class CampaignApprovalStatus(str, Enum):
    APPROVED = "approved"
    REJECTED = "rejected"
    INVALIDATED = "invalidated"


class SmtpSecurityMode(str, Enum):
    STARTTLS = "starttls"
    IMPLICIT_TLS = "implicit_tls"
    PLAINTEXT = "plaintext"


class SmtpAuthMode(str, Enum):
    NONE = "none"
    PASSWORD = "password"


class SenderConnectionStatus(str, Enum):
    PENDING_CONFIGURATION = "pending_configuration"
    UNTESTED = "untested"
    CONNECTED = "connected"
    FAILED = "failed"


class SenderAccountStatus(str, Enum):
    ACTIVE = "active"
    SUSPENDED = "suspended"


class SenderIdentityStatus(str, Enum):
    NOT_VERIFIED = "not_verified"


class SmtpFailureCategory(str, Enum):
    DNS_RESOLUTION = "dns_resolution"
    CONNECTION_REFUSED = "connection_refused"
    CONNECTION_TIMEOUT = "connection_timeout"
    TLS_FAILURE = "tls_failure"
    AUTHENTICATION_FAILURE = "authentication_failure"
    SERVER_REJECTION = "server_rejection"
    INVALID_CONFIGURATION = "invalid_configuration"
    ENCRYPTION_CONFIGURATION = "encryption_configuration"
    CONNECTION_ERROR = "connection_error"
    UNKNOWN = "unknown"


class ImapSecurityMode(str, Enum):
    IMPLICIT_TLS = "implicit_tls"
    STARTTLS = "starttls"
    PLAINTEXT = "plaintext"


class ImapAuthMode(str, Enum):
    NONE = "none"
    PASSWORD = "password"


class MailboxConnectionStatus(str, Enum):
    PENDING_CONFIGURATION = "pending_configuration"
    UNTESTED = "untested"
    CONNECTED = "connected"
    FAILED = "failed"


class MailboxAccountStatus(str, Enum):
    ACTIVE = "active"
    SUSPENDED = "suspended"


class InboundMessageStatus(str, Enum):
    RECEIVED = "received"
    PARSED = "parsed"
    FAILED = "failed"


class CampaignExecutionStatus(str, Enum):
    ACTIVE = "active"
    PAUSED = "paused"
    COMPLETED = "completed"
    CANCELLED = "cancelled"
    FAILED = "failed"


class DeliveryAttemptStatus(str, Enum):
    PENDING = "pending"
    SENDING = "sending"
    ACCEPTED = "accepted"
    RETRY_SCHEDULED = "retry_scheduled"
    FAILED = "failed"
    BLOCKED = "blocked"
    UNCERTAIN = "uncertain"
    CANCELLED = "cancelled"


class FollowUpProgressionStatus(str, Enum):
    PENDING = "pending"
    ACTIVE = "active"
    COMPLETED = "completed"
    STOPPED = "stopped"
    BLOCKED = "blocked"
    FAILED = "failed"
    UNCERTAIN = "uncertain"
    CANCELLED = "cancelled"


class FollowUpRunStatus(str, Enum):
    SCHEDULED = "scheduled"
    SENDING = "sending"
    ACCEPTED = "accepted"
    SKIPPED = "skipped"
    BLOCKED = "blocked"
    FAILED = "failed"
    UNCERTAIN = "uncertain"
    CANCELLED = "cancelled"


class DeliveryFailureCategory(str, Enum):
    AUTHENTICATION = "authentication"
    CONFIGURATION = "configuration"
    TLS = "tls"
    CONNECTION = "connection"
    RATE_LIMITED = "rate_limited"
    RECIPIENT_REJECTED = "recipient_rejected"
    SENDER_REJECTED = "sender_rejected"
    MESSAGE_REJECTED = "message_rejected"
    SUPPRESSED = "suppressed"
    INELIGIBLE = "ineligible"
    QUIET_HOURS = "quiet_hours"
    LIMIT_REACHED = "limit_reached"
    EMERGENCY_STOP = "emergency_stop"
    APPROVAL_INVALID = "approval_invalid"
    SENDER_INVALID = "sender_invalid"
    AMBIGUOUS = "ambiguous"
    UNKNOWN = "unknown"


class ImapFailureCategory(str, Enum):
    DNS_RESOLUTION = "dns_resolution"
    CONNECTION_REFUSED = "connection_refused"
    CONNECTION_TIMEOUT = "connection_timeout"
    TLS_FAILURE = "tls_failure"
    AUTHENTICATION_FAILURE = "authentication_failure"
    MAILBOX_UNAVAILABLE = "mailbox_unavailable"
    INVALID_CONFIGURATION = "invalid_configuration"
    ENCRYPTION_CONFIGURATION = "encryption_configuration"
    CONNECTION_ERROR = "connection_error"
    PARSE_ERROR = "parse_error"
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


class ConversationStatus(str, Enum):
    OPEN = "open"
    AWAITING_REPLY = "awaiting_reply"
    REPLIED = "replied"
    NEEDS_REVIEW = "needs_review"
    CLOSED = "closed"


class ConversationAssociationStatus(str, Enum):
    LINKED = "linked"
    UNMATCHED = "unmatched"
    AMBIGUOUS = "ambiguous"
    REVIEWED = "reviewed"


class ConversationMessageDirection(str, Enum):
    INBOUND = "inbound"
    OUTBOUND = "outbound"


class ConversationMessageAssociationStatus(str, Enum):
    LINKED = "linked"
    AMBIGUOUS = "ambiguous"
    UNMATCHED = "unmatched"


class ReplyClassificationCategory(str, Enum):
    POSITIVE_INTEREST = "positive_interest"
    NEGATIVE_RESPONSE = "negative_response"
    REFERRAL = "referral"
    REQUEST_INFORMATION = "request_information"
    OUT_OF_OFFICE = "out_of_office"
    UNSUBSCRIBE = "unsubscribe"
    COMPLAINT = "complaint"
    BOUNCE_DELIVERY_FAILURE = "bounce_delivery_failure"
    UNCERTAIN = "uncertain"


class ReplyClassificationSource(str, Enum):
    MANUAL = "manual"
    RULE = "rule"


class WorkflowSource(str, Enum):
    TEMPLATE = "template"
    CUSTOM = "custom"
    AI = "ai"


class WorkflowStatus(str, Enum):
    DRAFT = "draft"
    PENDING_APPROVAL = "pending_approval"
    APPROVED = "approved"
    ACTIVE = "active"
    PAUSED = "paused"
    ARCHIVED = "archived"


class WorkflowTriggerType(str, Enum):
    MANUAL = "manual"
    CAMPAIGN_APPROVED = "campaign_approved"
    PROSPECT_QUALIFIED = "prospect_qualified"


class WorkflowActionType(str, Enum):
    DISCOVER_COMPANIES = "discover_companies"
    DISCOVER_PEOPLE = "discover_people"
    CREATE_OR_UPDATE_LEADS = "create_or_update_leads"
    QUALIFY_LEADS = "qualify_leads"
    PREPARE_CAMPAIGN_DRAFTS = "prepare_campaign_drafts"
    SUBMIT_CAMPAIGN = "submit_campaign"
    EXECUTE_CAMPAIGN = "execute_campaign"
    FLAG_REVIEW = "flag_review"


class WorkflowConditionType(str, Enum):
    LEADS_QUALIFIED = "leads_qualified"
    CAMPAIGN_APPROVED = "campaign_approved"
    CAMPAIGN_STATUS = "campaign_status"
    RECIPIENTS_ELIGIBLE = "recipients_eligible"
    NO_STOP_SIGNALS = "no_stop_signals"
    HAS_REPLIES = "has_replies"


class WorkflowExecutionStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    PAUSED = "paused"
    NEEDS_REVIEW = "needs_review"
    COMPLETED = "completed"
    FAILED = "failed"
    BLOCKED = "blocked"
    CANCELLED = "cancelled"


class WorkflowStepStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    RETRY_SCHEDULED = "retry_scheduled"
    COMPLETED = "completed"
    SKIPPED = "skipped"
    BLOCKED = "blocked"
    FAILED = "failed"
    NEEDS_REVIEW = "needs_review"
    CANCELLED = "cancelled"


class WorkflowPlanStatus(str, Enum):
    PROPOSED = "proposed"
    APPROVED = "approved"
    REJECTED = "rejected"


class OpportunityStatus(str, Enum):
    OPEN = "open"
    QUALIFIED = "qualified"
    WON = "won"
    LOST = "lost"
    DISQUALIFIED = "disqualified"


class OpportunityStage(str, Enum):
    DISCOVERY = "discovery"
    INITIAL_CONTACT = "initial_contact"
    NEEDS_ASSESSMENT = "needs_assessment"
    PROPOSAL = "proposal"
    NEGOTIATION = "negotiation"
    CLOSED = "closed"


class FeatureSnapshotStatus(str, Enum):
    CREATED = "created"
    PARTIAL = "partial"
    FAILED = "failed"


class PredictiveModelType(str, Enum):
    DETERMINISTIC_BASELINE = "deterministic_baseline"
    LOGISTIC_REGRESSION = "logistic_regression"


class PredictiveModelStatus(str, Enum):
    DRAFT = "draft"
    BASELINE = "baseline"
    VALIDATED = "validated"
    ACTIVE = "active"
    RETIRED = "retired"


class PredictionType(str, Enum):
    READINESS_FIT_BASELINE = "readiness_fit_baseline"
    OPPORTUNITY_LIKELIHOOD = "opportunity_likelihood"


class PredictionStatus(str, Enum):
    GENERATED = "generated"
    SUPERSEDED = "superseded"
    FAILED = "failed"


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
    DISCOVERY_SEARCHED = "discovery_searched"
    DISCOVERY_RESULT_CONVERTED = "discovery_result_converted"
    PEOPLE_DISCOVERY_SEARCH_FAILED = "people_discovery_search_failed"
    PEOPLE_DISCOVERY_REVIEWED = "people_discovery_reviewed"
    PEOPLE_DISCOVERY_SAVE_ATTEMPTED = "people_discovery_save_attempted"
    CAMPAIGN_CREATED = "campaign_created"
    CAMPAIGN_UPDATED = "campaign_updated"
    CAMPAIGN_SUBMITTED = "campaign_submitted"
    CAMPAIGN_APPROVED = "campaign_approved"
    CAMPAIGN_REJECTED = "campaign_rejected"
    CAMPAIGN_APPROVAL_INVALIDATED = "campaign_approval_invalidated"
    CAMPAIGN_PAUSED = "campaign_paused"
    CAMPAIGN_CANCELLED = "campaign_cancelled"
    CAMPAIGN_RECIPIENT_ADDED = "campaign_recipient_added"
    CAMPAIGN_RECIPIENT_REVIEWED = "campaign_recipient_reviewed"
    CAMPAIGN_RECIPIENT_REMOVED = "campaign_recipient_removed"
    CAMPAIGN_MESSAGE_DRAFT_SAVED = "campaign_message_draft_saved"
    CONTACT_SUPPRESSED = "contact_suppressed"
    CONTACT_SUPPRESSION_REMOVED = "contact_suppression_removed"
    SENDER_ACCOUNT_CREATED = "sender_account_created"
    SENDER_ACCOUNT_UPDATED = "sender_account_updated"
    SENDER_ACCOUNT_CREDENTIALS_REPLACED = "sender_account_credentials_replaced"
    SENDER_ACCOUNT_TEST_STARTED = "sender_account_test_started"
    SENDER_ACCOUNT_TEST_SUCCEEDED = "sender_account_test_succeeded"
    SENDER_ACCOUNT_TEST_FAILED = "sender_account_test_failed"
    SENDER_ACCOUNT_SUSPENDED = "sender_account_suspended"
    SENDER_ACCOUNT_REACTIVATED = "sender_account_reactivated"
    MAILBOX_ACCOUNT_CREATED = "mailbox_account_created"
    MAILBOX_ACCOUNT_UPDATED = "mailbox_account_updated"
    MAILBOX_ACCOUNT_CREDENTIALS_REPLACED = "mailbox_account_credentials_replaced"
    MAILBOX_ACCOUNT_TEST_STARTED = "mailbox_account_test_started"
    MAILBOX_ACCOUNT_TEST_SUCCEEDED = "mailbox_account_test_succeeded"
    MAILBOX_ACCOUNT_TEST_FAILED = "mailbox_account_test_failed"
    MAILBOX_ACCOUNT_SUSPENDED = "mailbox_account_suspended"
    MAILBOX_ACCOUNT_REACTIVATED = "mailbox_account_reactivated"
    INBOUND_RETRIEVAL_STARTED = "inbound_retrieval_started"
    INBOUND_RETRIEVAL_COMPLETED = "inbound_retrieval_completed"
    INBOUND_RETRIEVAL_FAILED = "inbound_retrieval_failed"
    CAMPAIGN_SENDER_ASSIGNED = "campaign_sender_assigned"
    DELIVERY_EXECUTION_ACTIVATED = "delivery_execution_activated"
    DELIVERY_EXECUTION_PAUSED = "delivery_execution_paused"
    DELIVERY_EXECUTION_RESUMED = "delivery_execution_resumed"
    DELIVERY_EXECUTION_CANCELLED = "delivery_execution_cancelled"
    DELIVERY_EXECUTION_COMPLETED = "delivery_execution_completed"
    DELIVERY_ATTEMPT_CREATED = "delivery_attempt_created"
    DELIVERY_ATTEMPT_ACCEPTED = "delivery_attempt_accepted"
    DELIVERY_ATTEMPT_FAILED = "delivery_attempt_failed"
    DELIVERY_ATTEMPT_RETRY_SCHEDULED = "delivery_attempt_retry_scheduled"
    DELIVERY_ATTEMPT_UNCERTAIN = "delivery_attempt_uncertain"
    DELIVERY_GATE_REJECTED = "delivery_gate_rejected"
    DELIVERY_EMERGENCY_STOP_CHANGED = "delivery_emergency_stop_changed"
    DELIVERY_SETTINGS_UPDATED = "delivery_settings_updated"
    CONVERSATION_CREATED = "conversation_created"
    CONVERSATION_STATUS_UPDATED = "conversation_status_updated"
    CONVERSATION_ASSOCIATION_MARKED_REVIEW = "conversation_association_marked_review"
    CONVERSATION_ASSOCIATION_RESOLVED = "conversation_association_resolved"
    CONVERSATION_CLASSIFICATION_RECORDED = "conversation_classification_recorded"
    CONVERSATION_CLASSIFICATION_CORRECTED = "conversation_classification_corrected"
    CONVERSATION_NO_CONTACT_RECORDED = "conversation_no_contact_recorded"
    FOLLOW_UP_SEQUENCE_UPDATED = "follow_up_sequence_updated"
    FOLLOW_UP_SCHEDULED = "follow_up_scheduled"
    FOLLOW_UP_ACCEPTED = "follow_up_accepted"
    FOLLOW_UP_SKIPPED = "follow_up_skipped"
    FOLLOW_UP_BLOCKED = "follow_up_blocked"
    FOLLOW_UP_FAILED = "follow_up_failed"
    FOLLOW_UP_UNCERTAIN = "follow_up_uncertain"
    FOLLOW_UP_CANCELLED = "follow_up_cancelled"
    FOLLOW_UP_COMPLETED = "follow_up_completed"
    WORKFLOW_CREATED = "workflow_created"
    WORKFLOW_UPDATED = "workflow_updated"
    WORKFLOW_SUBMITTED = "workflow_submitted"
    WORKFLOW_APPROVED = "workflow_approved"
    WORKFLOW_REJECTED = "workflow_rejected"
    WORKFLOW_ACTIVATED = "workflow_activated"
    WORKFLOW_PAUSED = "workflow_paused"
    WORKFLOW_RESUMED = "workflow_resumed"
    WORKFLOW_ARCHIVED = "workflow_archived"
    WORKFLOW_EXECUTION_STARTED = "workflow_execution_started"
    WORKFLOW_STEP_COMPLETED = "workflow_step_completed"
    WORKFLOW_STEP_SKIPPED = "workflow_step_skipped"
    WORKFLOW_STEP_BLOCKED = "workflow_step_blocked"
    WORKFLOW_STEP_FAILED = "workflow_step_failed"
    WORKFLOW_STEP_NEEDS_REVIEW = "workflow_step_needs_review"
    WORKFLOW_STEP_RETRY_SCHEDULED = "workflow_step_retry_scheduled"
    WORKFLOW_STEP_RECOVERED = "workflow_step_recovered"
    WORKFLOW_EXECUTION_RECOVERED = "workflow_execution_recovered"
    WORKFLOW_EXECUTION_COMPLETED = "workflow_execution_completed"
    WORKFLOW_EXECUTION_PAUSED = "workflow_execution_paused"
    WORKFLOW_EXECUTION_RESUMED = "workflow_execution_resumed"
    WORKFLOW_EXECUTION_CANCELLED = "workflow_execution_cancelled"
    WORKFLOW_EXECUTION_BLOCKED = "workflow_execution_blocked"
    WORKFLOW_EXECUTION_FAILED = "workflow_execution_failed"
    WORKFLOW_PLAN_PROPOSED = "workflow_plan_proposed"
    WORKFLOW_PLAN_APPROVED = "workflow_plan_approved"
    WORKFLOW_PLAN_REJECTED = "workflow_plan_rejected"
    OPPORTUNITY_CREATED = "opportunity_created"
    OPPORTUNITY_UPDATED = "opportunity_updated"
    OPPORTUNITY_STAGE_CHANGED = "opportunity_stage_changed"
    OPPORTUNITY_QUALIFIED = "opportunity_qualified"
    OPPORTUNITY_WON = "opportunity_won"
    OPPORTUNITY_LOST = "opportunity_lost"
    OPPORTUNITY_DISQUALIFIED = "opportunity_disqualified"
    OPPORTUNITY_REOPENED = "opportunity_reopened"
    PROSPECT_FEATURE_SNAPSHOT_CREATED = "prospect_feature_snapshot_created"
    PROSPECT_PREDICTION_GENERATED = "prospect_prediction_generated"
    PREDICTIVE_MODEL_REGISTERED = "predictive_model_registered"
    BUSINESS_LIBRARY_SOURCE_CONFIGURED = "business_library_source_configured"
    BUSINESS_LIBRARY_SOURCE_UPDATED = "business_library_source_updated"
    BUSINESS_LIBRARY_SYNC_REQUESTED = "business_library_sync_requested"
    BUSINESS_LIBRARY_SYNC_PAUSED = "business_library_sync_paused"
    BUSINESS_LIBRARY_SYNC_RESUMED = "business_library_sync_resumed"
    BUSINESS_LIBRARY_SYNC_COMPLETED = "business_library_sync_completed"
    BUSINESS_LIBRARY_SYNC_FAILED = "business_library_sync_failed"
    BUSINESS_LIBRARY_IMPORT_UPLOADED = "business_library_import_uploaded"
    BUSINESS_LIBRARY_IMPORT_MAPPED = "business_library_import_mapped"
    BUSINESS_LIBRARY_IMPORT_VALIDATED = "business_library_import_validated"
    BUSINESS_LIBRARY_IMPORT_CONFIRMED = "business_library_import_confirmed"
    BUSINESS_LIBRARY_IMPORT_COMPLETED = "business_library_import_completed"
    BUSINESS_LIBRARY_IMPORT_FAILED = "business_library_import_failed"
    BUSINESS_LIBRARY_RECORD_UPDATED = "business_library_record_updated"
    BUSINESS_LIBRARY_RECORD_EXCLUDED = "business_library_record_excluded"
    BUSINESS_LIBRARY_RECORD_REACTIVATED = "business_library_record_reactivated"
    BUSINESS_LIBRARY_RECORD_DELETED = "business_library_record_deleted"


def enum_values(enum_class: type[Enum]) -> list[str]:
    return [member.value for member in enum_class]
