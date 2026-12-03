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
