"""AI acquisition-plan proposal provider abstraction.

AI is strictly a proposal assistant. A configured provider turns a natural
language objective into a validated structured plan. When no provider is
configured (or the provider fails) the service reports an explicit
unavailable error instead of simulating a plan. Plans are persisted only as
PROPOSED and require explicit human approval before a draft workflow exists.
"""
from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request
import uuid
from dataclasses import dataclass
from typing import Any, Protocol

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.models.enums import AuditEventType, WorkflowPlanStatus
from app.models.workflow import WorkflowPlanProposal
from app.schemas.workflow import AcquisitionPlan
from app.services import workflow_validation
from app.services.audit import record_audit_event
from app.services.errors import WorkflowAIUnavailable, WorkflowValidationError

logger = logging.getLogger(__name__)


class AIProvider(Protocol):
    name: str
    model: str

    def generate_plan(self, *, objective: str, timeout_seconds: float) -> AcquisitionPlan:
        ...


class UnavailableAIProvider:
    name = "unavailable"
    model = ""

    def __init__(self, reason: str) -> None:
        self.reason = reason

    def generate_plan(
        self, *, objective: str, timeout_seconds: float
    ) -> AcquisitionPlan:
        raise WorkflowAIUnavailable(self.reason)


_SYSTEM_PROMPT = """You are a conservative acquisition workflow planning assistant.
Convert the user's objective into a STRUCTURED JSON plan for a fixed set of
supported workflow actions. Do not perform actions. Do not write emails to be
sent. Do not activate campaigns.

Supported action_type values and allowed config keys:
- discover_companies: company_name, country, use_icp_context, limit, convert_to_leads
- discover_people: organisation_id, person_name, job_title, department, seniority, location_country, limit, save_results, create_leads
- create_or_update_leads: lead_id, display_name, organisation_id, contact_id, source, priority, notes, status, use_previous_discovery, allow_duplicate, allow_update
- qualify_leads: lead_ids, require_icp_fit
- prepare_campaign_drafts: campaign_id, campaign_name, campaign_description, subject, body, body_format, recipient_lead_ids, recipient_contact_ids, sender_account_id, use_qualified_leads
- submit_campaign: campaign_id
- execute_campaign: campaign_id
- flag_review: reason, suggested_next_action

Supported condition objects ({"type": ..., parameters}) are:
- leads_qualified: min_count, lead_ids
- campaign_approved: campaign_id
- campaign_status: status, campaign_id
- recipients_eligible: min_count, campaign_id
- no_stop_signals: campaign_id
- has_replies: min_count, category, campaign_id

Allowed condition category values include positive_interest, negative_response,
referral, request_information, out_of_office, unsubscribe, complaint,
bounce_delivery_failure, uncertain. Allowed campaign status values are draft,
in_review, approved, scheduled, active, paused, completed, cancelled.

Return ONLY a JSON object with exactly these keys:
- objective (string)
- target_market (string)
- criteria (array of strings)
- discovery_steps, qualification_steps, contact_steps, outreach_steps
  (arrays of {"action_type", "label", "config", "conditions"})
- approvals (non-empty array of strings that includes human approval/review)
- missing_information (array of strings)
- assumptions (array of strings)
- user_facts (array of strings; each item MUST be a verbatim phrase copied from
  the user's objective)
- inferred_suggestions (array of strings)

Safety rules:
1. Never invent companies, contacts, email addresses, buying signals, budgets,
   technologies, or any other fact not present in the objective. Put unknowns
   in missing_information and mark research ideas as inferred_suggestions.
2. user_facts must only contain facts explicitly stated in the objective.
3. Only propose the supported actions above. Never propose sending directly,
   activating without approval, external providers, SMS, WhatsApp or LinkedIn,
   or autonomous replies.
4. Approval gates are mandatory: include at least one approval/review item, and
   use flag_review where a human must inspect results.
5. If the objective does not provide enough detail for a field, omit the field
   if optional or add a short item to missing_information instead of guessing.
"""


def _response_format() -> dict[str, Any]:
    return {"type": "json_object"}


class OpenAICompatibleProvider:
    """Minimal OpenAI-compatible chat-completions provider (no SDK needed)."""

    def __init__(
        self,
        *,
        provider_name: str,
        api_key: str,
        model: str,
        base_url: str,
        max_plan_chars: int,
    ) -> None:
        self.name = provider_name
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")
        self.max_plan_chars = max_plan_chars

    def generate_plan(
        self, *, objective: str, timeout_seconds: float
    ) -> AcquisitionPlan:
        payload = {
            "model": self.model,
            "temperature": 0,
            "messages": [
                {"role": "system", "content": _SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": (
                        "Objective supplied by the workspace user:\n"
                        f"{objective}"
                    ),
                },
            ],
            "response_format": _response_format(),
        }
        request = urllib.request.Request(
            f"{self.base_url}/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=timeout_seconds) as response:
                raw_body = response.read(2_000_001)
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            logger.warning(
                "AI plan provider request failed",
                extra={"event": "workflow_ai_request_failed"},
            )
            raise WorkflowAIUnavailable(
                "The AI provider could not be reached. No plan was created."
            ) from exc
        if len(raw_body) > 2_000_000:
            raise WorkflowAIUnavailable(
                "The AI provider response was too large; no plan was created."
            )
        try:
            body = json.loads(raw_body.decode("utf-8"))
            content = body["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError, UnicodeDecodeError) as exc:
            raise WorkflowAIUnavailable(
                "The AI provider returned an unexpected response format; "
                "no plan was created."
            ) from exc
        if not isinstance(content, str):
            raise WorkflowAIUnavailable(
                "The AI provider returned a non-text plan; no plan was created."
            )
        if not content.strip() or len(content) > self.max_plan_chars:
            raise WorkflowAIUnavailable(
                "The AI provider returned an empty or oversized plan; "
                "no plan was created."
            )
        try:
            data = json.loads(content)
        except ValueError as exc:
            raise WorkflowAIUnavailable(
                "The AI provider returned invalid JSON; no plan was created."
            ) from exc
        if not isinstance(data, dict):
            raise WorkflowAIUnavailable(
                "The AI provider plan must be a JSON object; no plan was created."
            )
        try:
            plan = AcquisitionPlan.model_validate(data)
        except ValidationError as exc:
            first = exc.errors()[0] if exc.errors() else {}
            location = ".".join(str(part) for part in first.get("loc", ()))
            message = first.get("msg", "invalid plan")
            detail = f"{location}: {message}" if location else str(message)
            raise WorkflowAIUnavailable(
                "The AI provider returned a plan that failed safety/schema "
                f"validation ({detail}); no plan was created."
            ) from exc
        return plan


def get_ai_provider(settings: Settings | None = None) -> AIProvider:
    settings = settings or get_settings()
    provider_name = (settings.ai_provider or "").strip().lower()
    if not provider_name:
        return UnavailableAIProvider(
            "The AI assistant is not configured: no AI provider is set. "
            "Configure AI_PROVIDER, AI_API_KEY and AI_MODEL to enable plan "
            "proposals."
        )
    api_key = (
        settings.ai_api_key.get_secret_value().strip()
        if settings.ai_api_key is not None
        else ""
    )
    if not api_key:
        return UnavailableAIProvider(
            "The AI assistant is not configured: AI_API_KEY is missing."
        )
    model = (settings.ai_model or "").strip()
    if not model:
        return UnavailableAIProvider(
            "The AI assistant is not configured: AI_MODEL is missing."
        )
    if provider_name not in {"openai", "openai_compatible"}:
        return UnavailableAIProvider(
            f"The configured AI provider '{provider_name}' is not supported."
        )
    return OpenAICompatibleProvider(
        provider_name=provider_name,
        api_key=api_key,
        model=model,
        base_url=settings.ai_base_url,
        max_plan_chars=settings.ai_max_plan_chars,
    )


def _normalise(text: str) -> str:
    return " ".join(text.lower().split())


def _validate_grounded_facts(plan: AcquisitionPlan | dict, supplied_objective: str) -> None:
    objective = _normalise(supplied_objective)
    facts = plan.user_facts if isinstance(plan, AcquisitionPlan) else plan.get("user_facts", [])
    for fact in facts:
        if _normalise(str(fact)) not in objective:
            raise WorkflowValidationError(
                "The AI provider returned user_facts that are not grounded in "
                "the supplied objective; no plan was created."
            )
    steps = plan.flattened_steps() if isinstance(plan, AcquisitionPlan) else AcquisitionPlan.model_validate(plan).flattened_steps()
    for step in steps:
        workflow_validation.validate_step_definition(
            action_type=step["action_type"],
            config=step["config"],
            conditions=step["conditions"],
            label=step["label"],
        )


def propose_plan(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    objective: str,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    provider: AIProvider | None = None,
) -> WorkflowPlanProposal:
    cleaned_objective = " ".join(objective.split()).strip()
    if len(cleaned_objective) < 10:
        raise ValueError("Objective must be at least 10 characters")
    settings = get_settings()
    resolved_provider = provider or get_ai_provider(settings)
    plan = resolved_provider.generate_plan(
        objective=cleaned_objective,
        timeout_seconds=settings.ai_timeout_seconds,
    )
    _validate_grounded_facts(plan, cleaned_objective)
    proposal = WorkflowPlanProposal(
        workspace_id=workspace_id,
        objective=cleaned_objective,
        status=WorkflowPlanStatus.PROPOSED,
        provider=getattr(resolved_provider, "name", None),
        model=getattr(resolved_provider, "model", None),
        plan_data=plan.model_dump(mode="json"),
        created_by_membership_id=actor_membership_id,
    )
    db.add(proposal)
    db.flush()
    record_audit_event(
        db,
        AuditEventType.WORKFLOW_PLAN_PROPOSED,
        actor_user_id=actor_user_id,
        workspace_id=workspace_id,
        target_type="workflow_plan_proposal",
        target_id=str(proposal.id),
        event_data={
            "provider": proposal.provider,
            "model": proposal.model,
            "step_count": len(plan.flattened_steps()),
            "missing_information_count": len(plan.missing_information),
        },
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(proposal)
    return proposal


@dataclass(frozen=True)
class FakeAIProvider:
    """Test/DI helper that returns a pre-built plan without network access."""

    plan: AcquisitionPlan
    name: str = "test"
    model: str = "test-model"

    def generate_plan(
        self, *, objective: str, timeout_seconds: float
    ) -> AcquisitionPlan:
        return self.plan
