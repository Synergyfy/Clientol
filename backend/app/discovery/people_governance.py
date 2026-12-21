from dataclasses import dataclass

from app.discovery.people_base import PeopleDiscoveryConnector
from app.models.enums import SourceLicenceStatus, SourceStatus
from app.models.intelligence import DataSource


@dataclass(frozen=True)
class PeopleSourceEligibility:
    eligible: bool
    message: str


def evaluate_people_source(
    source: DataSource,
    *,
    connector: PeopleDiscoveryConnector | None,
    feature_enabled: bool,
) -> PeopleSourceEligibility:
    """Evaluate all independent people-discovery eligibility gates."""

    if not feature_enabled:
        return PeopleSourceEligibility(
            eligible=False,
            message="External people discovery is disabled.",
        )
    if connector is None:
        return PeopleSourceEligibility(
            eligible=False,
            message="No people connector is registered for this source.",
        )
    if source.connector_key != connector.key:
        return PeopleSourceEligibility(
            eligible=False,
            message="The source connector does not match the registered connector.",
        )
    if source.status != SourceStatus.ACTIVE:
        return PeopleSourceEligibility(
            eligible=False,
            message="Source is operationally disabled.",
        )
    if source.licence_status != SourceLicenceStatus.APPROVED:
        return PeopleSourceEligibility(
            eligible=False,
            message=(
                f"Source licence status is {source.licence_status.value}; "
                "people discovery is blocked."
            ),
        )
    if not source.commercial_use_allowed:
        return PeopleSourceEligibility(
            eligible=False,
            message="Commercial use is not permitted for this source.",
        )
    if not source.permitted_fields:
        return PeopleSourceEligibility(
            eligible=False,
            message="Permitted source fields have not been established.",
        )

    problems = connector.validate_configuration()
    if problems:
        return PeopleSourceEligibility(
            eligible=False,
            message="; ".join(problems),
        )
    return PeopleSourceEligibility(
        eligible=True,
        message="Approved for company-scoped people discovery.",
    )
