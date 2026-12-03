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
