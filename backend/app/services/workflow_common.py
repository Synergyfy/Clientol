"""Shared internal helpers for the acquisition workflow engine.

Contains loop-internal outcome exceptions and small context helpers. These are
not HTTP-facing concepts; the engine translates them into durable step and
execution outcomes.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Iterable


class StepBlocked(Exception):
    """A step cannot proceed because an explicit requirement is not met."""


class StepNeedsReview(Exception):
    """A step hands control back to a human reviewer."""

    def __init__(self, reason: str, result: dict[str, Any] | None = None) -> None:
        super().__init__(reason)
        self.reason = reason
        self.result = dict(result or {})


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def as_uuid(value: Any, *, field: str = "value") -> uuid.UUID:
    if isinstance(value, uuid.UUID):
        return value
    try:
        return uuid.UUID(str(value))
    except (TypeError, ValueError, AttributeError) as exc:
        raise StepBlocked(f"{field} is not a valid UUID") from exc


def uuid_text(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, uuid.UUID):
        return str(value)
    text = str(value).strip()
    try:
        return str(uuid.UUID(text))
    except ValueError:
        return None


def context_of(execution: Any) -> dict[str, Any]:
    raw = execution.context
    return dict(raw) if isinstance(raw, dict) else {}


def artifacts_of(execution: Any) -> dict[str, dict[str, Any]]:
    raw = context_of(execution).get("artifacts")
    if not isinstance(raw, dict):
        return {}
    return {
        str(key): value
        for key, value in raw.items()
        if isinstance(value, dict)
    }


def latest_artifact(
    execution: Any,
    action_types: Iterable[str],
) -> dict[str, Any] | None:
    wanted = set(action_types)
    artifacts = artifacts_of(execution)
    snapshot = execution.snapshot if isinstance(execution.snapshot, dict) else {}
    steps = snapshot.get("steps") if isinstance(snapshot, dict) else []
    if not isinstance(steps, list):
        return None
    for step in reversed(steps):
        if not isinstance(step, dict):
            continue
        if step.get("action_type") not in wanted:
            continue
        artifact = artifacts.get(str(step.get("key") or step.get("idempotency_key")))
        if isinstance(artifact, dict):
            return artifact
    return None


def _uuid_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    cleaned: list[str] = []
    for item in value:
        text = uuid_text(item)
        if text is not None and text not in cleaned:
            cleaned.append(text)
    return cleaned


def context_lead_ids(execution: Any) -> list[str]:
    artifacts = artifacts_of(execution)
    snapshot = execution.snapshot if isinstance(execution.snapshot, dict) else {}
    steps = snapshot.get("steps") if isinstance(snapshot, dict) else []
    ordered: list[str] = []
    if isinstance(steps, list):
        for step in steps:
            if not isinstance(step, dict):
                continue
            artifact = artifacts.get(str(step.get("key") or step.get("idempotency_key")))
            if not isinstance(artifact, dict):
                continue
            for candidate in (
                _uuid_list(artifact.get("lead_ids")),
                _uuid_list(artifact.get("qualified_lead_ids")),
            ):
                for lead_id in candidate:
                    if lead_id not in ordered:
                        ordered.append(lead_id)
    return ordered


def context_qualified_lead_ids(execution: Any) -> list[str]:
    artifacts = artifacts_of(execution)
    snapshot = execution.snapshot if isinstance(execution.snapshot, dict) else {}
    steps = snapshot.get("steps") if isinstance(snapshot, dict) else []
    qualified: list[str] = []
    if isinstance(steps, list):
        for step in reversed(steps):
            if not isinstance(step, dict):
                continue
            if step.get("action_type") != "qualify_leads":
                continue
            artifact = artifacts.get(str(step.get("key") or step.get("idempotency_key")))
            if not isinstance(artifact, dict):
                continue
            for lead_id in _uuid_list(artifact.get("qualified_lead_ids")):
                if lead_id not in qualified:
                    qualified.append(lead_id)
            if qualified:
                break
    return qualified


def context_organisation_ids(execution: Any) -> list[str]:
    artifacts = artifacts_of(execution)
    snapshot = execution.snapshot if isinstance(execution.snapshot, dict) else {}
    steps = snapshot.get("steps") if isinstance(snapshot, dict) else []
    ordered: list[str] = []
    if isinstance(steps, list):
        for step in steps:
            if not isinstance(step, dict):
                continue
            artifact = artifacts.get(str(step.get("key") or step.get("idempotency_key")))
            if not isinstance(artifact, dict):
                continue
            for org in artifact.get("organisations") or []:
                if isinstance(org, dict):
                    org_id = uuid_text(org.get("organisation_id") or org.get("id"))
                    if org_id and org_id not in ordered:
                        ordered.append(org_id)
            for key in ("organisation_id", "organisation_ids"):
                if key == "organisation_id":
                    org_id = uuid_text(artifact.get(key))
                    if org_id and org_id not in ordered:
                        ordered.append(org_id)
                else:
                    for value in _uuid_list(artifact.get(key)):
                        if value not in ordered:
                            ordered.append(value)
    return ordered


def resolve_campaign_id(
    execution: Any,
    *,
    explicit: Any = None,
    trigger_payload: dict[str, Any] | None = None,
) -> uuid.UUID | None:
    text = uuid_text(explicit)
    if text is not None:
        return uuid.UUID(text)
    payload = trigger_payload
    if payload is None:
        payload = context_of(execution).get("trigger_payload")
    if isinstance(payload, dict):
        text = uuid_text(payload.get("campaign_id"))
        if text is not None:
            return uuid.UUID(text)
    artifact = latest_artifact(
        execution,
        (
            WorkflowActionType.EXECUTE_CAMPAIGN.value,
            WorkflowActionType.SUBMIT_CAMPAIGN.value,
            WorkflowActionType.PREPARE_CAMPAIGN_DRAFTS.value,
        ),
    )
    if artifact is not None:
        text = uuid_text(artifact.get("campaign_id"))
        if text is not None:
            return uuid.UUID(text)
    return None


def merge_context(
    execution: Any,
    *,
    artifacts: dict[str, Any] | None = None,
    progress: dict[str, Any] | None = None,
) -> dict[str, Any]:
    context = context_of(execution)
    if artifacts is not None:
        merged = dict(context.get("artifacts") or {})
        merged.update(artifacts)
        context["artifacts"] = merged
    if progress is not None:
        merged_progress = dict(context.get("progress") or {})
        merged_progress.update(progress)
        context["progress"] = merged_progress
    execution.context = context
    return context
