"""Strict validation for the supported acquisition workflow component set.

The workflow builder is deliberately not a general-purpose automation engine.
Only the listed action types, condition types and configuration keys are
accepted. Unknown keys, unsupported actions and malformed parameters are
rejected before a workflow can be saved or executed.
"""
from __future__ import annotations

import uuid
from typing import Any

from app.models.enums import (
    CampaignMessageFormat,
    CampaignStatus,
    LeadPriority,
    LeadStatus,
    ReplyClassificationCategory,
    WorkflowActionType,
    WorkflowConditionType,
    WorkflowTriggerType,
)

MAX_STEPS = 20
MAX_CONDITIONS_PER_STEP = 10
MAX_LIST_ITEMS = 25

_ACTION_VALUES = {item.value for item in WorkflowActionType}
_CONDITION_VALUES = {item.value for item in WorkflowConditionType}

_ALLOWED_CONFIG_KEYS: dict[str, frozenset[str]] = {
    WorkflowActionType.DISCOVER_COMPANIES.value: frozenset(
        {
            "company_name",
            "country",
            "use_icp_context",
            "limit",
            "convert_to_leads",
        }
    ),
    WorkflowActionType.DISCOVER_PEOPLE.value: frozenset(
        {
            "organisation_id",
            "person_name",
            "job_title",
            "department",
            "seniority",
            "location_country",
            "limit",
            "save_results",
            "create_leads",
        }
    ),
    WorkflowActionType.CREATE_OR_UPDATE_LEADS.value: frozenset(
        {
            "lead_id",
            "display_name",
            "organisation_id",
            "contact_id",
            "source",
            "priority",
            "notes",
            "status",
            "use_previous_discovery",
            "allow_duplicate",
            "allow_update",
        }
    ),
    WorkflowActionType.QUALIFY_LEADS.value: frozenset(
        {
            "lead_ids",
            "require_icp_fit",
        }
    ),
    WorkflowActionType.PREPARE_CAMPAIGN_DRAFTS.value: frozenset(
        {
            "campaign_id",
            "campaign_name",
            "campaign_description",
            "subject",
            "body",
            "body_format",
            "recipient_lead_ids",
            "recipient_contact_ids",
            "sender_account_id",
            "use_qualified_leads",
        }
    ),
    WorkflowActionType.SUBMIT_CAMPAIGN.value: frozenset({"campaign_id"}),
    WorkflowActionType.EXECUTE_CAMPAIGN.value: frozenset({"campaign_id"}),
    WorkflowActionType.FLAG_REVIEW.value: frozenset(
        {
            "reason",
            "suggested_next_action",
        }
    ),
}

_ALLOWED_CONDITION_KEYS: dict[str, frozenset[str]] = {
    WorkflowConditionType.LEADS_QUALIFIED.value: frozenset(
        {"lead_ids", "min_count"}
    ),
    WorkflowConditionType.CAMPAIGN_APPROVED.value: frozenset({"campaign_id"}),
    WorkflowConditionType.CAMPAIGN_STATUS.value: frozenset(
        {"campaign_id", "status"}
    ),
    WorkflowConditionType.RECIPIENTS_ELIGIBLE.value: frozenset(
        {"campaign_id", "min_count"}
    ),
    WorkflowConditionType.NO_STOP_SIGNALS.value: frozenset({"campaign_id"}),
    WorkflowConditionType.HAS_REPLIES.value: frozenset(
        {"campaign_id", "min_count", "category"}
    ),
}

_TRIGGER_CONFIG_KEYS: dict[str, frozenset[str]] = {
    WorkflowTriggerType.MANUAL.value: frozenset(),
    WorkflowTriggerType.CAMPAIGN_APPROVED.value: frozenset({"campaign_id"}),
    WorkflowTriggerType.PROSPECT_QUALIFIED.value: frozenset({"icp_id"}),
}


def _clean_text(
    value: Any,
    *,
    field: str,
    max_length: int,
    required: bool = False,
) -> str | None:
    if value is None:
        if required:
            raise ValueError(f"{field} is required")
        return None
    if not isinstance(value, str):
        raise ValueError(f"{field} must be a string")
    cleaned = value.strip()
    if not cleaned:
        if required:
            raise ValueError(f"{field} cannot be blank")
        return None
    if len(cleaned) > max_length:
        raise ValueError(f"{field} must be at most {max_length} characters")
    return cleaned


def _clean_bool(value: Any, *, field: str) -> bool:
    if not isinstance(value, bool):
        raise ValueError(f"{field} must be true or false")
    return value


def _clean_int(
    value: Any,
    *,
    field: str,
    minimum: int,
    maximum: int,
) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError(f"{field} must be an integer")
    if value < minimum or value > maximum:
        raise ValueError(
            f"{field} must be between {minimum} and {maximum}"
        )
    return value


def _clean_uuid(value: Any, *, field: str) -> str:
    if isinstance(value, uuid.UUID):
        return str(value)
    if not isinstance(value, str):
        raise ValueError(f"{field} must be a UUID string")
    try:
        return str(uuid.UUID(value.strip()))
    except ValueError as exc:
        raise ValueError(f"{field} must be a valid UUID") from exc


def _clean_uuid_list(
    value: Any,
    *,
    field: str,
    allow_empty: bool = True,
) -> list[str]:
    if not isinstance(value, list):
        raise ValueError(f"{field} must be a list of UUID strings")
    if len(value) > MAX_LIST_ITEMS:
        raise ValueError(f"{field} may contain at most {MAX_LIST_ITEMS} items")
    if not value and not allow_empty:
        raise ValueError(f"{field} must contain at least one item")
    cleaned: list[str] = []
    for index, item in enumerate(value):
        cleaned.append(_clean_uuid(item, field=f"{field}[{index}]"))
    if len(set(cleaned)) != len(cleaned):
        raise ValueError(f"{field} contains duplicate items")
    return cleaned


def validate_trigger(
    trigger_type: WorkflowTriggerType | str,
    trigger_config: dict[str, Any] | None,
) -> tuple[WorkflowTriggerType, dict[str, Any]]:
    try:
        resolved = (
            trigger_type
            if isinstance(trigger_type, WorkflowTriggerType)
            else WorkflowTriggerType(str(trigger_type))
        )
    except ValueError as exc:
        allowed = ", ".join(sorted(item.value for item in WorkflowTriggerType))
        raise ValueError(f"trigger_type must be one of: {allowed}") from exc
    raw = trigger_config or {}
    if not isinstance(raw, dict):
        raise ValueError("trigger_config must be an object")
    allowed_keys = _TRIGGER_CONFIG_KEYS[resolved.value]
    unknown = sorted(set(raw) - allowed_keys)
    if unknown:
        raise ValueError(
            "Unsupported trigger_config field(s) for "
            f"{resolved.value}: {', '.join(unknown)}"
        )
    cleaned: dict[str, Any] = {}
    if "campaign_id" in raw and raw["campaign_id"] is not None:
        cleaned["campaign_id"] = _clean_uuid(
            raw["campaign_id"], field="trigger_config.campaign_id"
        )
    if "icp_id" in raw and raw["icp_id"] is not None:
        cleaned["icp_id"] = _clean_uuid(
            raw["icp_id"], field="trigger_config.icp_id"
        )
    return resolved, cleaned


def validate_step_config(
    action_type: WorkflowActionType | str,
    config: dict[str, Any] | None,
) -> dict[str, Any]:
    try:
        action = (
            action_type
            if isinstance(action_type, WorkflowActionType)
            else WorkflowActionType(str(action_type))
        )
    except ValueError as exc:
        allowed = ", ".join(sorted(_ACTION_VALUES))
        raise ValueError(
            f"Unsupported workflow action '{action_type}'. Allowed actions: {allowed}"
        ) from exc
    raw = config or {}
    if not isinstance(raw, dict):
        raise ValueError("Step config must be an object")
    unknown = sorted(set(raw) - _ALLOWED_CONFIG_KEYS[action.value])
    if unknown:
        raise ValueError(
            f"Unsupported config field(s) for {action.value}: "
            f"{', '.join(unknown)}"
        )
    cleaned: dict[str, Any] = {}
    for key, value in raw.items():
        field = f"{action.value}.{key}"
        if action == WorkflowActionType.DISCOVER_COMPANIES:
            if key == "company_name":
                cleaned[key] = _clean_text(
                    value, field=field, max_length=200
                )
            elif key == "country":
                text = _clean_text(value, field=field, max_length=2)
                if text is not None and (
                    len(text) != 2 or not text.isalpha()
                ):
                    raise ValueError(
                        f"{field} must be a two-letter ISO country code"
                    )
                cleaned[key] = text.upper() if text else None
            elif key == "use_icp_context":
                cleaned[key] = _clean_bool(value, field=field)
            elif key == "limit":
                cleaned[key] = _clean_int(
                    value, field=field, minimum=1, maximum=MAX_LIST_ITEMS
                )
            elif key == "convert_to_leads":
                cleaned[key] = _clean_bool(value, field=field)
        elif action == WorkflowActionType.DISCOVER_PEOPLE:
            if key == "organisation_id":
                cleaned[key] = _clean_uuid(value, field=field)
            elif key in {
                "person_name",
                "job_title",
                "department",
                "seniority",
                "location_country",
            }:
                cleaned[key] = _clean_text(value, field=field, max_length=200)
            elif key == "limit":
                cleaned[key] = _clean_int(
                    value, field=field, minimum=1, maximum=MAX_LIST_ITEMS
                )
            elif key in {"save_results", "create_leads"}:
                cleaned[key] = _clean_bool(value, field=field)
        elif action == WorkflowActionType.CREATE_OR_UPDATE_LEADS:
            if key in {"lead_id", "organisation_id", "contact_id"}:
                if value is not None:
                    cleaned[key] = _clean_uuid(value, field=field)
            elif key in {"display_name", "source"}:
                cleaned[key] = _clean_text(value, field=field, max_length=200)
            elif key == "notes":
                cleaned[key] = _clean_text(value, field=field, max_length=5000)
            elif key == "priority":
                text = _clean_text(value, field=field, max_length=20)
                if text is not None:
                    try:
                        cleaned[key] = LeadPriority(text.lower()).value
                    except ValueError as exc:
                        raise ValueError(
                            f"{field} must be one of: "
                            + ", ".join(item.value for item in LeadPriority)
                        ) from exc
            elif key == "status":
                text = _clean_text(value, field=field, max_length=20)
                if text is not None:
                    try:
                        cleaned[key] = LeadStatus(text.lower()).value
                    except ValueError as exc:
                        raise ValueError(
                            f"{field} must be one of: "
                            + ", ".join(item.value for item in LeadStatus)
                        ) from exc
            elif key in {
                "use_previous_discovery",
                "allow_duplicate",
                "allow_update",
            }:
                cleaned[key] = _clean_bool(value, field=field)
        elif action == WorkflowActionType.QUALIFY_LEADS:
            if key == "lead_ids":
                cleaned[key] = _clean_uuid_list(value, field=field)
            elif key == "require_icp_fit":
                cleaned[key] = _clean_bool(value, field=field)
        elif action == WorkflowActionType.PREPARE_CAMPAIGN_DRAFTS:
            if key in {
                "campaign_id",
                "sender_account_id",
            }:
                if value is not None:
                    cleaned[key] = _clean_uuid(value, field=field)
            elif key == "campaign_name":
                cleaned[key] = _clean_text(value, field=field, max_length=200)
            elif key == "campaign_description":
                cleaned[key] = _clean_text(value, field=field, max_length=5000)
            elif key == "subject":
                cleaned[key] = _clean_text(value, field=field, max_length=500)
            elif key == "body":
                cleaned[key] = _clean_text(value, field=field, max_length=50_000)
            elif key == "body_format":
                text = _clean_text(value, field=field, max_length=20)
                if text is not None:
                    try:
                        cleaned[key] = CampaignMessageFormat(text.lower()).value
                    except ValueError as exc:
                        raise ValueError(
                            f"{field} must be one of: "
                            + ", ".join(
                                item.value for item in CampaignMessageFormat
                            )
                        ) from exc
            elif key in {"recipient_lead_ids", "recipient_contact_ids"}:
                cleaned[key] = _clean_uuid_list(value, field=field)
            elif key == "use_qualified_leads":
                cleaned[key] = _clean_bool(value, field=field)
        elif action in {
            WorkflowActionType.SUBMIT_CAMPAIGN,
            WorkflowActionType.EXECUTE_CAMPAIGN,
        }:
            if key == "campaign_id" and value is not None:
                cleaned[key] = _clean_uuid(value, field=field)
        elif action == WorkflowActionType.FLAG_REVIEW:
            if key == "reason":
                cleaned[key] = _clean_text(
                    value, field=field, max_length=1000, required=True
                )
            elif key == "suggested_next_action":
                cleaned[key] = _clean_text(value, field=field, max_length=300)

    if action == WorkflowActionType.FLAG_REVIEW and not cleaned.get("reason"):
        raise ValueError("flag_review requires a non-empty reason")
    if action == WorkflowActionType.PREPARE_CAMPAIGN_DRAFTS:
        # Subject/body may come from the template; if a step explicitly
        # configures drafts, both must be present together and non-empty.
        if ("subject" in cleaned) != ("body" in cleaned):
            raise ValueError(
                "prepare_campaign_drafts requires both subject and body when "
                "providing draft content"
            )
    return cleaned


def validate_condition(condition: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(condition, dict):
        raise ValueError("Each condition must be an object")
    raw = dict(condition)
    condition_type = raw.pop("type", None)
    if not isinstance(condition_type, str) or (
        condition_type not in _CONDITION_VALUES
    ):
        allowed = ", ".join(sorted(_CONDITION_VALUES))
        raise ValueError(
            f"Unsupported workflow condition '{condition_type}'. Allowed conditions: {allowed}"
        )
    unknown = sorted(set(raw) - _ALLOWED_CONDITION_KEYS[condition_type])
    if unknown:
        raise ValueError(
            f"Unsupported parameter(s) for condition {condition_type}: "
            f"{', '.join(unknown)}"
        )
    cleaned: dict[str, Any] = {"type": condition_type}
    for key, value in raw.items():
        field = f"{condition_type}.{key}"
        if key in {"lead_ids"}:
            cleaned[key] = _clean_uuid_list(value, field=field)
        elif key in {
            "campaign_id",
        }:
            if value is not None:
                cleaned[key] = _clean_uuid(value, field=field)
        elif key == "min_count":
            cleaned[key] = _clean_int(
                value, field=field, minimum=0, maximum=100
            )
        elif key == "status":
            text = _clean_text(value, field=field, max_length=30)
            try:
                cleaned[key] = CampaignStatus(str(text)).value
            except ValueError as exc:
                raise ValueError(
                    f"{field} must be one of: "
                    + ", ".join(item.value for item in CampaignStatus)
                ) from exc
        elif key == "category":
            text = _clean_text(value, field=field, max_length=50)
            if text is not None:
                try:
                    cleaned[key] = ReplyClassificationCategory(
                        text.lower()
                    ).value
                except ValueError as exc:
                    raise ValueError(
                        f"{field} must be one of: "
                        + ", ".join(
                            item.value
                            for item in ReplyClassificationCategory
                        )
                    ) from exc
    if condition_type == WorkflowConditionType.CAMPAIGN_STATUS.value:
        if "status" not in cleaned:
            raise ValueError("campaign_status condition requires a status")
    if condition_type == WorkflowConditionType.LEADS_QUALIFIED.value:
        if "min_count" in cleaned and cleaned["min_count"] < 1:
            raise ValueError("leads_qualified.min_count must be at least 1")
    if condition_type == WorkflowConditionType.RECIPIENTS_ELIGIBLE.value:
        if "min_count" in cleaned and cleaned["min_count"] < 1:
            raise ValueError(
                "recipients_eligible.min_count must be at least 1"
            )
    return cleaned


def validate_conditions(conditions: list[dict[str, Any]] | None) -> list[dict[str, Any]]:
    raw = conditions or []
    if not isinstance(raw, list):
        raise ValueError("Conditions must be a list")
    if len(raw) > MAX_CONDITIONS_PER_STEP:
        raise ValueError(
            f"A step may have at most {MAX_CONDITIONS_PER_STEP} conditions"
        )
    return [validate_condition(item) for item in raw]


def validate_step_definition(
    *,
    action_type: WorkflowActionType | str,
    config: dict[str, Any] | None,
    conditions: list[dict[str, Any]] | None = None,
    label: str | None = None,
) -> dict[str, Any]:
    try:
        action = (
            action_type
            if isinstance(action_type, WorkflowActionType)
            else WorkflowActionType(str(action_type))
        )
    except ValueError as exc:
        allowed = ", ".join(sorted(_ACTION_VALUES))
        raise ValueError(
            f"Unsupported workflow action '{action_type}'. Allowed actions: {allowed}"
        ) from exc
    cleaned_label = _clean_text(label, field="step.label", max_length=200)
    return {
        "action_type": action.value,
        "label": cleaned_label,
        "config": validate_step_config(action, config),
        "conditions": validate_conditions(conditions),
    }


def validate_steps(
    steps: list[dict[str, Any]],
    *,
    max_steps: int = MAX_STEPS,
) -> list[dict[str, Any]]:
    if not isinstance(steps, list) or not steps:
        raise ValueError("A workflow requires at least one step")
    if len(steps) > min(max_steps, MAX_STEPS):
        raise ValueError(
            f"A workflow may have at most {min(max_steps, MAX_STEPS)} steps"
        )
    cleaned: list[dict[str, Any]] = []
    for index, step in enumerate(steps, start=1):
        if not isinstance(step, dict):
            raise ValueError(f"Step {index} must be an object")
        try:
            cleaned.append(
                validate_step_definition(
                    action_type=step.get("action_type"),
                    config=step.get("config") or {},
                    conditions=step.get("conditions") or [],
                    label=step.get("label"),
                )
            )
        except ValueError as exc:
            raise ValueError(f"Step {index}: {exc}") from exc
    return cleaned
