"""Small, curated library of editable acquisition workflow templates.

Templates are versioned static definitions. Instantiating a template copies its
current definition into the workspace workflow's own steps and revision rows, so
changing a template later never silently alters an existing workflow or an
already-running execution.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.models.enums import WorkflowTriggerType
from app.services.workflow_validation import (
    validate_steps,
    validate_trigger,
)


@dataclass(frozen=True)
class WorkflowTemplate:
    key: str
    version: int
    name: str
    description: str
    trigger_type: WorkflowTriggerType
    trigger_config: dict[str, Any]
    config: dict[str, Any]
    steps: tuple[dict[str, Any], ...]

    def as_dict(self) -> dict[str, Any]:
        return {
            "key": self.key,
            "version": self.version,
            "name": self.name,
            "description": self.description,
            "trigger_type": self.trigger_type,
            "trigger_config": dict(self.trigger_config),
            "config": dict(self.config),
            "steps": [dict(step) for step in self.steps],
        }


_TEMPLATES: tuple[WorkflowTemplate, ...] = (
    WorkflowTemplate(
        key="find_and_qualify_prospects",
        version=1,
        name="Find and qualify prospects",
        description=(
            "Search governed discovery sources for companies matching the "
            "active ICP, create workspace leads, assess them against the ICP "
            "and route qualified prospects to human review."
        ),
        trigger_type=WorkflowTriggerType.MANUAL,
        trigger_config={},
        config={"review_required": True},
        steps=(
            {
                "action_type": "discover_companies",
                "label": "Discover companies matching the active ICP",
                "config": {
                    "use_icp_context": True,
                    "limit": 10,
                    "convert_to_leads": False,
                },
                "conditions": [],
            },
            {
                "action_type": "create_or_update_leads",
                "label": "Create workspace leads from discovery evidence",
                "config": {
                    "use_previous_discovery": True,
                    "status": "researching",
                    "source": "discovery",
                },
                "conditions": [],
            },
            {
                "action_type": "qualify_leads",
                "label": "Assess leads against the ICP",
                "config": {"require_icp_fit": True},
                "conditions": [],
            },
            {
                "action_type": "flag_review",
                "label": "Queue qualified prospects for human review",
                "config": {
                    "reason": (
                        "Review the qualified prospects and confirm the "
                        "evidence before any outreach is prepared."
                    )
                },
                "conditions": [
                    {"type": "leads_qualified", "min_count": 1},
                ],
            },
        ),
    ),
    WorkflowTemplate(
        key="discover_decision_makers",
        version=1,
        name="Discover decision-makers",
        description=(
            "Search governed people discovery for an organisation, save "
            "permitted contacts and leads, and hand the results to a human "
            "reviewer."
        ),
        trigger_type=WorkflowTriggerType.MANUAL,
        trigger_config={},
        config={"review_required": True},
        steps=(
            {
                "action_type": "discover_people",
                "label": "Discover decision-makers for the organisation",
                "config": {
                    "limit": 10,
                    "save_results": True,
                    "create_leads": True,
                },
                "conditions": [],
            },
            {
                "action_type": "flag_review",
                "label": "Review discovered decision-makers",
                "config": {
                    "reason": (
                        "Review the discovered decision-makers and confirm "
                        "contact details before outreach."
                    )
                },
                "conditions": [],
            },
        ),
    ),
    WorkflowTemplate(
        key="prepare_personalised_outreach",
        version=1,
        name="Prepare personalised outreach",
        description=(
            "Prepare a campaign draft for qualified workspace leads using "
            "known fields only, submit it for independent human approval and "
            "flag it for review. It never approves or activates the campaign."
        ),
        trigger_type=WorkflowTriggerType.MANUAL,
        trigger_config={},
        config={"review_required": True},
        steps=(
            {
                "action_type": "prepare_campaign_drafts",
                "label": "Prepare campaign draft and recipient message drafts",
                "config": {
                    "campaign_name": "Personalised outreach",
                    "campaign_description": (
                        "Prepared by a workspace workflow. Human approval is "
                        "required before sending."
                    ),
                    "subject": "{{company_name}} — a quick note",
                    "body": (
                        "Hello {{first_name}},\n\n"
                        "I am reaching out regarding {{company_name}}. Replace "
                        "this line with your approved value proposition.\n\n"
                        "Best regards"
                    ),
                    "body_format": "plain_text",
                    "use_qualified_leads": True,
                },
                "conditions": [],
            },
            {
                "action_type": "submit_campaign",
                "label": "Submit the campaign for human approval",
                "config": {},
                "conditions": [],
            },
            {
                "action_type": "flag_review",
                "label": "Hand off to a human approver",
                "config": {
                    "reason": (
                        "Campaign is submitted for independent human approval. "
                        "The workflow does not approve, activate or send it."
                    )
                },
                "conditions": [],
            },
        ),
    ),
    WorkflowTemplate(
        key="run_approved_campaign",
        version=1,
        name="Run approved campaign",
        description=(
            "Activate delivery for a campaign that already has a current "
            "approval, approved eligible recipients and no stop signals. The "
            "existing delivery engine and pre-send safety gate still apply."
        ),
        trigger_type=WorkflowTriggerType.MANUAL,
        trigger_config={},
        config={"review_required": False},
        steps=(
            {
                "action_type": "execute_campaign",
                "label": "Activate the approved campaign delivery",
                "config": {},
                "conditions": [
                    {"type": "campaign_approved"},
                    {"type": "recipients_eligible", "min_count": 1},
                    {"type": "no_stop_signals"},
                ],
            },
        ),
    ),
    WorkflowTemplate(
        key="manage_replies_identify_interest",
        version=1,
        name="Manage replies and identify interest",
        description=(
            "Check for inbound replies classified as positive interest and "
            "route the campaign to a human reviewer. It never sends a reply or "
            "negotiates automatically."
        ),
        trigger_type=WorkflowTriggerType.MANUAL,
        trigger_config={},
        config={"review_required": True},
        steps=(
            {
                "action_type": "flag_review",
                "label": "Review positive-interest replies",
                "config": {
                    "reason": (
                        "Review replies classified as positive interest and "
                        "choose the next human follow-up."
                    ),
                    "suggested_next_action": (
                        "Open the conversation and review reply evidence."
                    ),
                },
                "conditions": [
                    {
                        "type": "has_replies",
                        "min_count": 1,
                        "category": "positive_interest",
                    },
                    {"type": "no_stop_signals"},
                ],
            },
        ),
    ),
)

_TEMPLATES_BY_KEY = {template.key: template for template in _TEMPLATES}


# Validate curated templates at import time so a bad edit fails immediately.
for _template in _TEMPLATES:
    validate_trigger(_template.trigger_type, _template.trigger_config)
    validate_steps(
        [
            {
                "action_type": step["action_type"],
                "label": step.get("label"),
                "config": step.get("config") or {},
                "conditions": step.get("conditions") or [],
            }
            for step in _template.steps
        ]
    )


def list_templates() -> list[WorkflowTemplate]:
    return list(_TEMPLATES)


def get_template(key: str) -> WorkflowTemplate | None:
    return _TEMPLATES_BY_KEY.get(key)


def list_workflow_templates() -> list[dict[str, Any]]:
    return [t.as_dict() for t in list_templates()]


def workflow_template_payload(key: str) -> dict[str, Any]:
    t = get_template(key)
    if t is None:
        raise ValueError("Workflow template not found")
    return t.as_dict()
