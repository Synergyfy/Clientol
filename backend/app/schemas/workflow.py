from __future__ import annotations

import re
import uuid
from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import (
    WorkflowActionType,
    WorkflowExecutionStatus,
    WorkflowPlanStatus,
    WorkflowSource,
    WorkflowStatus,
    WorkflowStepStatus,
    WorkflowTriggerType,
)
from app.services import workflow_validation

_PLAN_SECTION_ACTIONS: dict[str, set[str]] = {
    "discovery_steps": {
        WorkflowActionType.DISCOVER_COMPANIES.value,
        WorkflowActionType.DISCOVER_PEOPLE.value,
    },
    "qualification_steps": {
        WorkflowActionType.CREATE_OR_UPDATE_LEADS.value,
        WorkflowActionType.QUALIFY_LEADS.value,
    },
    "contact_steps": {
        WorkflowActionType.DISCOVER_PEOPLE.value,
        WorkflowActionType.CREATE_OR_UPDATE_LEADS.value,
    },
    "outreach_steps": {
        WorkflowActionType.PREPARE_CAMPAIGN_DRAFTS.value,
        WorkflowActionType.SUBMIT_CAMPAIGN.value,
        WorkflowActionType.EXECUTE_CAMPAIGN.value,
        WorkflowActionType.FLAG_REVIEW.value,
    },
}

_PLAN_STEP_SECTIONS = tuple(_PLAN_SECTION_ACTIONS)
_MAX_PLAN_ACTION_STEPS = 20
_ALLOWED_PAYLOAD_KEYS = {
    "lead_id",
    "organisation_id",
    "contact_id",
    "campaign_id",
    "company_name",
    "country",
}


def _clean_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class WorkflowStepInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action_type: WorkflowActionType
    label: str | None = Field(default=None, max_length=200)
    config: dict[str, Any] = Field(default_factory=dict)
    conditions: list[dict[str, Any]] = Field(default_factory=list, max_length=10)

    @field_validator("label")
    @classmethod
    def clean_label(cls, value: str | None) -> str | None:
        return _clean_optional(value)

    @model_validator(mode="after")
    def validate_definition(self) -> "WorkflowStepInput":
        cleaned = workflow_validation.validate_step_definition(
            action_type=self.action_type,
            config=self.config,
            conditions=self.conditions,
            label=self.label,
        )
        self.label = cleaned["label"]
        self.config = cleaned["config"]
        self.conditions = cleaned["conditions"]
        return self


class WorkflowCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    template_key: str | None = Field(default=None, max_length=100)
    template_version: int | None = Field(default=None, ge=1)
    trigger_type: WorkflowTriggerType | None = None
    trigger_config: dict[str, Any] = Field(default_factory=dict)
    config: dict[str, Any] = Field(default_factory=dict)
    steps: list[WorkflowStepInput] | None = Field(default=None, max_length=20)

    @field_validator("name", "description", "template_key")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional(value)

    @model_validator(mode="after")
    def validate_shape(self) -> "WorkflowCreate":
        if self.steps is not None and len(self.steps) == 0:
            raise ValueError("A workflow requires at least one step")
        if self.template_key is not None and self.steps is not None:
            raise ValueError(
                "Create a workflow either from a template or with custom "
                "steps, not both"
            )
        if self.template_key is None and self.steps is None:
            raise ValueError(
                "Either template_key or at least one step is required"
            )
        if self.template_version is not None and self.template_key is None:
            raise ValueError("template_version requires template_key")
        return self


class WorkflowUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    trigger_type: WorkflowTriggerType | None = None
    trigger_config: dict[str, Any] | None = None
    config: dict[str, Any] | None = None
    steps: list[WorkflowStepInput] | None = Field(default=None, max_length=20)
    change_reason: str | None = Field(default=None, max_length=200)

    @field_validator("name", "description", "change_reason")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional(value)

    @model_validator(mode="after")
    def validate_shape(self) -> "WorkflowUpdate":
        if self.steps is not None and len(self.steps) == 0:
            raise ValueError("A workflow requires at least one step")
        if (
            self.name is None
            and self.description is None
            and self.trigger_type is None
            and self.trigger_config is None
            and self.config is None
            and self.steps is None
        ):
            raise ValueError("At least one workflow field is required")
        return self


class WorkflowActionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    comment: str | None = Field(default=None, max_length=2000)

    @field_validator("comment")
    @classmethod
    def clean_comment(cls, value: str | None) -> str | None:
        return _clean_optional(value)


class WorkflowTriggerRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    idempotency_key: str | None = Field(default=None, min_length=1, max_length=300)
    trigger_payload: dict[str, Any] = Field(default_factory=dict)

    @field_validator("idempotency_key")
    @classmethod
    def clean_key(cls, value: str | None) -> str | None:
        return _clean_optional(value)

    @field_validator("trigger_payload")
    @classmethod
    def validate_payload(cls, value: dict[str, Any]) -> dict[str, Any]:
        unknown = sorted(set(value) - _ALLOWED_PAYLOAD_KEYS)
        if unknown:
            raise ValueError(
                "Unsupported trigger_payload field(s): " + ", ".join(unknown)
            )
        cleaned: dict[str, Any] = {}
        for key, item in value.items():
            if key in {"lead_id", "organisation_id", "contact_id", "campaign_id"}:
                if item is None:
                    continue
                try:
                    cleaned[key] = str(uuid.UUID(str(item)))
                except (ValueError, TypeError) as exc:
                    raise ValueError(f"trigger_payload.{key} must be a UUID") from exc
            elif key == "company_name":
                text = _clean_optional(item if isinstance(item, str) else None)
                if text is None or len(text) > 200:
                    raise ValueError(
                        "trigger_payload.company_name must be 1-200 characters"
                    )
                cleaned[key] = text
            elif key == "country":
                text = _clean_optional(item if isinstance(item, str) else None)
                if text is None or len(text) != 2 or not text.isalpha():
                    raise ValueError(
                        "trigger_payload.country must be a two-letter country code"
                    )
                cleaned[key] = text.upper()
        return cleaned


class WorkflowStepResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    workflow_id: UUID
    position: int
    action_type: str
    label: str | None
    config: dict[str, Any]
    conditions: list[dict[str, Any]]
    created_at: datetime
    updated_at: datetime


class WorkflowRevisionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    workflow_id: UUID
    revision: int
    name: str
    description: str | None
    template_key: str | None
    template_version: int
    source: WorkflowSource
    trigger_type: WorkflowTriggerType
    trigger_config: dict[str, Any]
    config: dict[str, Any]
    steps_snapshot: list[dict[str, Any]]
    actor_membership_id: UUID | None
    change_reason: str | None
    created_at: datetime


class WorkflowResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    name: str
    description: str | None
    template_key: str | None
    template_version: int
    source: WorkflowSource
    status: WorkflowStatus
    revision: int
    trigger_type: WorkflowTriggerType
    trigger_config: dict[str, Any]
    config: dict[str, Any]
    approved_revision: int | None
    approved_by_membership_id: UUID | None
    approved_at: datetime | None
    activated_at: datetime | None
    activated_by_membership_id: UUID | None
    paused_at: datetime | None
    paused_by_membership_id: UUID | None
    archived_at: datetime | None
    archived_by_membership_id: UUID | None
    created_by_membership_id: UUID | None
    updated_by_membership_id: UUID | None
    created_at: datetime
    updated_at: datetime
    steps: list[WorkflowStepResponse] = Field(default_factory=list)


class WorkflowDetailResponse(WorkflowResponse):
    revisions: list[WorkflowRevisionResponse] = Field(default_factory=list)


class TemplateStepResponse(BaseModel):
    action_type: str
    label: str | None
    config: dict[str, Any]
    conditions: list[dict[str, Any]]


class WorkflowTemplateResponse(BaseModel):
    key: str
    version: int
    name: str
    description: str
    trigger_type: WorkflowTriggerType
    trigger_config: dict[str, Any]
    config: dict[str, Any]
    steps: list[TemplateStepResponse]


class WorkflowStepExecutionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    workflow_execution_id: UUID
    workflow_step_id: UUID | None
    position: int
    action_type: str
    label: str | None
    config: dict[str, Any]
    conditions: list[dict[str, Any]]
    status: WorkflowStepStatus
    attempt_count: int
    idempotency_key: str
    started_at: datetime | None
    completed_at: datetime | None
    next_retry_at: datetime | None
    result: dict[str, Any] | None
    reason: str | None
    created_at: datetime
    updated_at: datetime


class WorkflowExecutionStatusResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workflow_id: UUID
    status: WorkflowExecutionStatus
    current_step_position: int | None = None
    completed_steps: int = 0
    total_steps: int = 0
    blocked_reason: str | None = None
    next_retry_at: datetime | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    updated_at: datetime | None = None


class WorkflowExecutionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    workflow_id: UUID
    workflow_revision: int
    trigger_type: WorkflowTriggerType
    trigger_payload: dict[str, Any]
    status: WorkflowExecutionStatus
    current_step_position: int | None
    idempotency_key: str
    requested_by_membership_id: UUID | None
    requested_at: datetime
    started_at: datetime | None
    completed_at: datetime | None
    paused_at: datetime | None
    paused_by_membership_id: UUID | None
    resumed_by_membership_id: UUID | None
    cancelled_at: datetime | None
    cancelled_by_membership_id: UUID | None
    next_retry_at: datetime | None
    failure_reason: str | None
    created_at: datetime
    updated_at: datetime
    steps: list[WorkflowStepExecutionResponse] = Field(default_factory=list)


class WorkflowProcessRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    limit: int | None = Field(default=None, ge=1, le=100)


class PlanStepProposal(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action_type: WorkflowActionType
    label: str = Field(min_length=1, max_length=200)
    config: dict[str, Any] = Field(default_factory=dict)
    conditions: list[dict[str, Any]] = Field(default_factory=list, max_length=10)

    @field_validator("label")
    @classmethod
    def clean_label(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Plan step label cannot be blank")
        return cleaned

    @model_validator(mode="after")
    def validate_definition(self) -> "PlanStepProposal":
        cleaned = workflow_validation.validate_step_definition(
            action_type=self.action_type,
            config=self.config,
            conditions=self.conditions,
            label=self.label,
        )
        self.label = cleaned["label"] or self.label
        self.config = cleaned["config"]
        self.conditions = cleaned["conditions"]
        return self


class AcquisitionPlan(BaseModel):
    model_config = ConfigDict(extra="forbid")

    objective: str = Field(min_length=1, max_length=2000)
    target_market: str = Field(min_length=1, max_length=1000)
    criteria: list[str] = Field(default_factory=list, max_length=30)
    discovery_steps: list[PlanStepProposal] = Field(
        default_factory=list, max_length=10
    )
    qualification_steps: list[PlanStepProposal] = Field(
        default_factory=list, max_length=10
    )
    contact_steps: list[PlanStepProposal] = Field(
        default_factory=list, max_length=10
    )
    outreach_steps: list[PlanStepProposal] = Field(
        default_factory=list, max_length=10
    )
    approvals: list[str] = Field(min_length=1, max_length=10)
    missing_information: list[str] = Field(default_factory=list, max_length=30)
    assumptions: list[str] = Field(default_factory=list, max_length=30)
    user_facts: list[str] = Field(default_factory=list, max_length=30)
    inferred_suggestions: list[str] = Field(default_factory=list, max_length=30)

    @field_validator(
        "objective",
        "target_market",
        mode="before",
    )
    @classmethod
    def clean_required(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator(
        "criteria",
        "approvals",
        "missing_information",
        "assumptions",
        "user_facts",
        "inferred_suggestions",
    )
    @classmethod
    def clean_text_lists(cls, value: list[str]) -> list[str]:
        cleaned: list[str] = []
        for item in value:
            if not isinstance(item, str):
                raise ValueError("List entries must be strings")
            text = item.strip()
            if not text:
                raise ValueError("List entries cannot be blank")
            if len(text) > 1000:
                raise ValueError("List entries must be at most 1000 characters")
            cleaned.append(text)
        return cleaned

    @model_validator(mode="after")
    def validate_plan_sections(self) -> "AcquisitionPlan":
        total = 0
        for section in _PLAN_STEP_SECTIONS:
            allowed = _PLAN_SECTION_ACTIONS[section]
            steps = getattr(self, section)
            total += len(steps)
            for index, step in enumerate(steps, start=1):
                if step.action_type.value not in allowed:
                    raise ValueError(
                        f"{section}[{index}] action '{step.action_type.value}' "
                        "is not supported in that section"
                    )
        if total == 0:
            raise ValueError("A plan requires at least one proposed action step")
        if total > _MAX_PLAN_ACTION_STEPS:
            raise ValueError(
                f"A plan may contain at most {_MAX_PLAN_ACTION_STEPS} action steps"
            )
        if not any(
            "approv" in item.lower() or "review" in item.lower()
            for item in self.approvals
        ):
            raise ValueError(
                "A plan must explicitly include human approval/review gates"
            )
        return self

    def flattened_steps(self) -> list[dict[str, Any]]:
        steps: list[dict[str, Any]] = []
        for section in _PLAN_STEP_SECTIONS:
            for step in getattr(self, section):
                steps.append(
                    {
                        "action_type": step.action_type.value,
                        "label": step.label,
                        "config": dict(step.config),
                        "conditions": list(step.conditions),
                    }
                )
        return steps


class WorkflowPlanRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    objective: str = Field(min_length=10, max_length=8000)

    @field_validator("objective")
    @classmethod
    def clean_objective(cls, value: str) -> str:
        cleaned = re.sub(r"\s+", " ", value).strip()
        if len(cleaned) < 10:
            raise ValueError("Objective must be at least 10 characters")
        return cleaned


class WorkflowPlanReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["approve", "reject"]
    comment: str | None = Field(default=None, max_length=1000)

    @field_validator("comment")
    @classmethod
    def clean_comment(cls, value: str | None) -> str | None:
        return _clean_optional(value)


class WorkflowPlanProposalResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    objective: str
    status: WorkflowPlanStatus
    provider: str | None
    model: str | None
    plan_data: AcquisitionPlan
    created_by_membership_id: UUID | None
    reviewed_by_membership_id: UUID | None
    reviewed_at: datetime | None
    workflow_id: UUID | None
    created_at: datetime
    updated_at: datetime


# Backward-compatible alias used by older code paths
WorkflowPlanResponse = WorkflowPlanProposalResponse
