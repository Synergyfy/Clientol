class ServiceError(Exception):
    """Base class for domain-service failures."""


class EmailAlreadyExistsError(ServiceError):
    pass


class IdentityConflictError(ServiceError):
    pass


class WorkspaceSlugConflict(ServiceError):
    pass


class MembershipConflict(ServiceError):
    pass


class IdentityProvisioningError(ServiceError):
    pass


class VerifiedEmailRequiredError(IdentityProvisioningError):
    pass


class ProvisioningEmailConflict(IdentityProvisioningError):
    pass


class DuplicateRecordError(ServiceError):
    """A likely duplicate exists, but records must never merge automatically."""

    def __init__(self, message: str, *, candidates: list[dict[str, str]]) -> None:
        super().__init__(message)
        self.candidates = candidates


class RecordNotWritableError(ServiceError):
    """A shared/global record cannot be changed through a workspace endpoint."""


class EmploymentConflictError(ServiceError):
    """A contact would end up with contradictory current employment records."""


class CampaignStateError(ServiceError):
    """A campaign operation is not valid in its current state."""


class CampaignValidationError(ServiceError):
    """Campaign preparation content is incomplete or invalid."""


class CampaignRecipientConflict(ServiceError):
    """A recipient or suppression already exists in this workspace/campaign."""


class SenderAccountValidationError(ServiceError):
    """Sender-account configuration is invalid or unsafe."""

    def __init__(self, message: str, *, category=None) -> None:
        super().__init__(message)
        self.category = category


class SenderAccountStateError(ServiceError):
    """A sender-account operation is not valid in its current state."""


class SenderAccountEncryptionError(ServiceError):
    """Sender credentials cannot be encrypted or decrypted safely."""


class MailboxAccountValidationError(ServiceError):
    """Inbound mailbox configuration is invalid or unsafe."""

    def __init__(self, message: str, *, category=None) -> None:
        super().__init__(message)
        self.category = category


class MailboxAccountStateError(ServiceError):
    """A mailbox operation is not valid in its current state."""


class MailboxAccountEncryptionError(ServiceError):
    """Mailbox credentials cannot be encrypted or decrypted safely."""


class DeliveryStateError(ServiceError):
    """A campaign execution operation is not valid in its current state."""


class DeliveryValidationError(ServiceError):
    """Campaign execution or delivery settings are invalid."""


class DeliveryConfigurationError(ServiceError):
    """A required delivery control is invalid or missing."""


class InboundRetrievalError(ServiceError):
    """A read-only IMAP retrieval could not be completed safely."""

    def __init__(self, message: str, *, category=None) -> None:
        super().__init__(message)
        self.category = category


class ConversationStateError(ServiceError):
    """A conversation operation is not valid in its current state."""


class ConversationValidationError(ServiceError):
    """A conversation association or classification is invalid."""


class WorkflowValidationError(ServiceError):
    """An acquisition workflow definition or request is invalid."""


class WorkflowStateError(ServiceError):
    """A workflow operation is not valid in the current lifecycle state."""


class WorkflowLimitError(ServiceError):
    """A configured workflow safety bound was reached."""


class WorkflowAIUnavailable(ServiceError):
    """The configured AI provider is missing or could not be reached."""


class OpportunityValidationError(ServiceError):
    """An opportunity request or cross-entity reference is invalid."""


class OpportunityStateError(ServiceError):
    """An opportunity lifecycle transition is not valid in its current state."""


class OpportunityDuplicateError(ServiceError):
    """An active opportunity already exists for this source record."""

    def __init__(self, message: str, *, existing_id: str) -> None:
        super().__init__(message)
        self.existing_id = existing_id


class PredictionValidationError(ServiceError):
    """A feature snapshot or prediction request is invalid."""


class PredictionStateError(ServiceError):
    """A predictive model or snapshot state prevents the requested operation."""
