import uuid
from dataclasses import dataclass
from typing import Literal

from app.discovery.people_base import PeopleConnectorPage

PeopleOperation = Literal["search", "fetch", "save"]


@dataclass(frozen=True)
class PeopleUsageEvent:
    """Provider-neutral usage data for later workspace accounting."""

    workspace_id: uuid.UUID
    provider_key: str
    operation: PeopleOperation
    result_count: int
    page: int
    page_size: int
    total: int | None = None
    has_more: bool | None = None
    estimated_credit_units: int | None = None
    provider_request_id: str | None = None
    error_code: str | None = None


@dataclass(frozen=True)
class PeopleSaveUsageEvent:
    """Provider-neutral save-attempt data for later workspace accounting."""

    workspace_id: uuid.UUID
    provider_key: str
    requested_count: int
    saved_count: int
    already_exists_count: int
    duplicate_count: int
    blocked_count: int
    failed_count: int
    leads_created: int


def build_people_save_usage(
    *,
    workspace_id: uuid.UUID,
    provider_key: str,
    requested_count: int,
    saved_count: int,
    already_exists_count: int,
    duplicate_count: int,
    blocked_count: int,
    failed_count: int,
    leads_created: int,
) -> PeopleSaveUsageEvent:
    return PeopleSaveUsageEvent(
        workspace_id=workspace_id,
        provider_key=provider_key,
        requested_count=requested_count,
        saved_count=saved_count,
        already_exists_count=already_exists_count,
        duplicate_count=duplicate_count,
        blocked_count=blocked_count,
        failed_count=failed_count,
        leads_created=leads_created,
    )


def build_people_search_usage(
    *,
    workspace_id: uuid.UUID,
    provider_key: str,
    page: PeopleConnectorPage,
) -> PeopleUsageEvent:
    return PeopleUsageEvent(
        workspace_id=workspace_id,
        provider_key=provider_key,
        operation="search",
        result_count=len(page.results),
        page=page.page,
        page_size=page.page_size,
        total=page.total,
        has_more=page.has_more,
        estimated_credit_units=page.estimated_credit_units,
        provider_request_id=page.provider_request_id,
    )
