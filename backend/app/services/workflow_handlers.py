"""Action handlers for the supported acquisition workflow component set.

Every handler reuses existing internal workspace services (discovery, people,
leads, assessment, outreach, follow-up templating and email delivery). No
public HTTP endpoint is called from a worker and no SMTP message is sent here.
"""
from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.discovery import people_save_service as people_save_service
from app.discovery import people_service
from app.discovery import service as discovery
from app.models.delivery import WorkspaceDeliverySettings
from app.models.enums import (
    CampaignMessageFormat,
    CampaignMessageStatus,
    CampaignRecipientStatus,
    LeadPriority,
    LeadStatus,
    QualificationMethod,
    QualificationStatus,
    WorkflowActionType,
)
from app.models.intelligence import Contact, Organisation
from app.models.lead import WorkspaceLead
from app.models.outreach import (
    CampaignRecipient,
    OutreachCampaign,
)
from app.models.sender_account import SenderAccount
from app.schemas.discovery import DiscoveryConvertRequest, DiscoverySearchRequest
from app.schemas.intelligence import (
    LeadCreate,
    LeadQualify,
    LeadUpdate,
)
from app.schemas.outreach import (
    CampaignCreate,
    MessageDraftUpsert,
    RecipientCreate,
)
from app.schemas.people_discovery import (
    PeopleDiscoverySaveRequest,
    PeopleDiscoverySaveSelection,
    PeopleDiscoverySearchRequest,
)
from app.services import (
    assessment,
    email_delivery,
    followups,
    leads,
    outreach,
)
from app.services.errors import CampaignRecipientConflict, DuplicateRecordError
from app.services.workflow_common import (
    StepBlocked,
    StepNeedsReview,
    as_uuid,
    context_lead_ids,
    context_organisation_ids,
    context_qualified_lead_ids,
    context_of,
    latest_artifact,
    resolve_campaign_id,
    uuid_text,
)


def _checkpoint_progress(
    db: Session,
    execution: Any,
    step_key: str,
    data: dict[str, Any],
) -> None:
    context = context_of(execution)
    progress = dict(context.get("progress") or {})
    entry = dict(progress.get(step_key) or {})
    entry.update(data)
    progress[step_key] = entry
    context["progress"] = progress
    execution.context = context
    db.commit()


def _progress(execution: Any, step_key: str) -> dict[str, Any]:
    context = context_of(execution)
    progress = context.get("progress")
    if not isinstance(progress, dict):
        return {}
    entry = progress.get(step_key)
    return dict(entry) if isinstance(entry, dict) else {}


def _step_key(step: Any) -> str:
    return str(step.idempotency_key)


def _campaign_for_step(
    db: Session,
    *,
    execution: Any,
    step: Any,
    trigger_payload: dict[str, Any],
) -> OutreachCampaign:
    config = step.config or {}
    campaign_id = resolve_campaign_id(
        execution,
        explicit=config.get("campaign_id"),
        trigger_payload=trigger_payload,
    )
    if campaign_id is None:
        raise StepBlocked(
            f"{step.action_type} requires a campaign_id in step config, "
            "trigger payload or a preceding campaign preparation step."
        )
    campaign = db.get(OutreachCampaign, campaign_id)
    if campaign is None or campaign.workspace_id != execution.workspace_id:
        raise StepBlocked("Campaign not found in this workspace.")
    return campaign


def _discover_companies(
    db: Session,
    *,
    execution: Any,
    step: Any,
    workflow: Any,
    trigger_payload: dict[str, Any],
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> dict[str, Any]:
    config = step.config or {}
    company_name = config.get("company_name") or trigger_payload.get("company_name")
    if not company_name:
        raise StepBlocked(
            "discover_companies requires a company_name in step config or "
            "the trigger payload. The workflow never invents a company."
        )
    country = config.get("country") or trigger_payload.get("country")
    limit = int(config.get("limit", 10))
    request = DiscoverySearchRequest(
        company_name=str(company_name),
        country=country,
        use_icp_context=bool(config.get("use_icp_context", True)),
        page=1,
        page_size=max(1, min(limit, 50)),
    )
    response = discovery.search_discovery(
        db,
        workspace_id=execution.workspace_id,
        request=request,
        actor_user_id=actor_user_id,
    )
    if not response.results:
        raise StepBlocked("Discovery returned no company results.")
    rows = list(response.results)[:limit]
    summaries: list[dict[str, Any]] = []
    lead_ids: list[str] = []
    organisations: dict[str, dict[str, Any]] = {}
    for result in rows:
        summaries.append(
            {
                "source_id": str(result.source_id),
                "source_record_id": result.source_record_id,
                "legal_name": result.legal_name,
                "country": result.country,
                "lei": result.lei,
                "existing_lead_id": uuid_text(result.existing_lead_id),
            }
        )
        if bool(config.get("convert_to_leads", False)):
            try:
                converted = discovery.convert_discovery_result(
                    db,
                    workspace_id=execution.workspace_id,
                    request=DiscoveryConvertRequest(
                        source_id=result.source_id,
                        source_record_id=result.source_record_id,
                    ),
                    actor_user_id=actor_user_id,
                )
            except DuplicateRecordError as exc:
                raise StepBlocked(
                    f"Discovery result '{result.legal_name}' could not be "
                    f"converted: {exc}"
                ) from exc
            lead_id = str(converted.lead.id)
            if lead_id not in lead_ids:
                lead_ids.append(lead_id)
            organisations[str(converted.organisation.id)] = {
                "organisation_id": str(converted.organisation.id),
                "name": converted.organisation.name,
            }
    if bool(config.get("convert_to_leads", False)) and not lead_ids:
        raise StepBlocked("No discovery results were converted to workspace leads.")
    return {
        "company_name": str(company_name),
        "country": country,
        "count": len(rows),
        "results": summaries,
        "lead_ids": lead_ids,
        "organisations": list(organisations.values()),
    }


def _discover_people(
    db: Session,
    *,
    execution: Any,
    step: Any,
    workflow: Any,
    trigger_payload: dict[str, Any],
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> dict[str, Any]:
    config = step.config or {}
    organisation_text = config.get("organisation_id") or trigger_payload.get(
        "organisation_id"
    )
    if not organisation_text:
        context_orgs = context_organisation_ids(execution)
        if context_orgs:
            organisation_text = context_orgs[-1]
    if not organisation_text:
        raise StepBlocked(
            "discover_people requires an organisation_id in step config, the "
            "trigger payload or a preceding discovery conversion."
        )
    organisation_id = as_uuid(organisation_text, field="organisation_id")
    organisation = db.get(Organisation, organisation_id)
    if (
        organisation is None
        or organisation.owner_workspace_id != execution.workspace_id
        or organisation.archived_at is not None
    ):
        raise StepBlocked(
            "Organisation not found in this workspace or is archived."
        )
    limit = int(config.get("limit", 10))
    request = PeopleDiscoverySearchRequest(
        person_name=config.get("person_name"),
        job_title=config.get("job_title"),
        department=config.get("department"),
        seniority=config.get("seniority"),
        location_country=config.get("location_country"),
        page=1,
        page_size=max(1, min(limit, 50)),
    )
    response = people_service.search_people(
        db,
        workspace_id=execution.workspace_id,
        organisation_id=organisation_id,
        request=request,
        actor_user_id=actor_user_id,
    )
    if not response.results:
        raise StepBlocked("People discovery returned no results.")
    summaries: list[dict[str, Any]] = [
        {
            "source_record_id": item.source_record_id,
            "full_name": item.full_name,
            "job_title": item.job_title,
            "company_match_category": item.company_match_category,
        }
        for item in response.results
    ]
    contact_ids: list[str] = []
    lead_ids: list[str] = []
    saved_count = already_exists_count = blocked_count = failed_count = 0
    if bool(config.get("save_results", False)):
        create_leads = bool(config.get("create_leads", False))
        selections = [
            PeopleDiscoverySaveSelection(
                selection_token=item.selection_token,
                create_lead=create_leads,
            )
            for item in list(response.results)[:25]
        ]
        save_response = people_save_service.save_people(
            db,
            workspace_id=execution.workspace_id,
            organisation_id=organisation_id,
            request=PeopleDiscoverySaveRequest(
                search_token=response.search_token,
                selections=selections,
            ),
            actor_user_id=actor_user_id,
            can_create_leads=create_leads,
        )
        saved_count = save_response.saved_count
        already_exists_count = save_response.already_exists_count
        blocked_count = save_response.blocked_count
        failed_count = save_response.failed_count
        messages: list[str] = []
        for item in save_response.results:
            if item.contact_id is not None:
                text = str(item.contact_id)
                if text not in contact_ids:
                    contact_ids.append(text)
            if item.lead is not None and item.lead.lead_id is not None:
                text = str(item.lead.lead_id)
                if text not in lead_ids:
                    lead_ids.append(text)
            if item.outcome in {"blocked", "failed"} and item.message:
                messages.append(item.message)
        if not contact_ids:
            detail = f": {'; '.join(messages[:3])}" if messages else "."
            raise StepBlocked(
                "People discovery did not save or match any contacts" + detail
            )
    return {
        "organisation_id": str(organisation_id),
        "result_count": len(response.results),
        "results": summaries,
        "contact_ids": contact_ids,
        "lead_ids": lead_ids,
        "saved_count": saved_count,
        "already_exists_count": already_exists_count,
        "blocked_count": blocked_count,
        "failed_count": failed_count,
    }


def _lead_update_fields(config: dict[str, Any]) -> dict[str, Any]:
    fields: dict[str, Any] = {}
    for key in ("display_name", "organisation_id", "contact_id", "source", "status", "priority", "notes"):
        if key not in config or config[key] is None:
            continue
        if key in {"organisation_id", "contact_id"}:
            fields[key] = as_uuid(config[key], field=key)
        else:
            fields[key] = config[key]
    return fields


def _lead_create_payload(
    config: dict[str, Any],
    *,
    display_name: str | None = None,
    organisation_id: uuid.UUID | None = None,
    allow_duplicate: bool = False,
) -> LeadCreate:
    org_value = organisation_id
    if org_value is None and config.get("organisation_id"):
        org_value = as_uuid(config["organisation_id"], field="organisation_id")
    contact_value = None
    if config.get("contact_id"):
        contact_value = as_uuid(config["contact_id"], field="contact_id")
    return LeadCreate(
        display_name=display_name if display_name is not None else config.get("display_name"),
        organisation_id=org_value,
        contact_id=contact_value,
        source=config.get("source") or "workflow",
        status=config.get("status") or LeadStatus.NEW.value,
        priority=config.get("priority") or LeadPriority.MEDIUM.value,
        notes=config.get("notes"),
        allow_duplicate=allow_duplicate,
    )


def _lead_org_summary(db: Session, lead: WorkspaceLead) -> dict[str, Any] | None:
    if lead.organisation_id is None:
        return None
    organisation = db.get(Organisation, lead.organisation_id)
    if organisation is None or organisation.owner_workspace_id != lead.workspace_id:
        return None
    return {
        "organisation_id": str(organisation.id),
        "name": organisation.name,
    }


def _create_or_update_leads(
    db: Session,
    *,
    execution: Any,
    step: Any,
    workflow: Any,
    trigger_payload: dict[str, Any],
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> dict[str, Any]:
    config = step.config or {}
    allow_update = bool(config.get("allow_update", True))
    allow_duplicate = bool(config.get("allow_duplicate", False))
    organisation_summaries: dict[str, dict[str, Any]] = {}

    def remember_org(db_session: Session, lead: WorkspaceLead) -> None:
        summary = _lead_org_summary(db_session, lead)
        if summary is not None:
            organisation_summaries[summary["organisation_id"]] = summary

    def update_existing(lead: WorkspaceLead) -> bool:
        if not allow_update:
            return False
        fields = _lead_update_fields(config)
        if not fields:
            return False
        leads.update_lead(
            db,
            workspace_id=execution.workspace_id,
            lead=lead,
            payload=LeadUpdate(**fields),
            actor_user_id=actor_user_id,
        )
        return True

    if config.get("lead_id"):
        lead_id = as_uuid(config["lead_id"], field="lead_id")
        lead = db.get(WorkspaceLead, lead_id)
        if lead is None or lead.workspace_id != execution.workspace_id:
            raise StepBlocked("Workspace lead not found in this workspace.")
        if not allow_update:
            raise StepBlocked(
                "create_or_update_leads.allow_update is false; refusing to "
                "update the existing lead."
            )
        fields = _lead_update_fields(config)
        if not fields:
            raise StepBlocked(
                "create_or_update_leads requires at least one update field "
                "when lead_id is provided."
            )
        updated = leads.update_lead(
            db,
            workspace_id=execution.workspace_id,
            lead=lead,
            payload=LeadUpdate(**fields),
            actor_user_id=actor_user_id,
        )
        remember_org(db, updated)
        return {
            "lead_ids": [str(updated.id)],
            "created_count": 0,
            "updated_count": 1,
            "skipped_count": 0,
            "organisations": list(organisation_summaries.values()),
        }

    if (
        config.get("display_name")
        or config.get("contact_id")
        or config.get("organisation_id")
    ):
        created = leads.create_lead(
            db,
            workspace_id=execution.workspace_id,
            payload=_lead_create_payload(
                config,
                allow_duplicate=allow_duplicate,
            ),
            actor_user_id=actor_user_id,
        )
        remember_org(db, created)
        return {
            "lead_ids": [str(created.id)],
            "created_count": 1,
            "updated_count": 0,
            "skipped_count": 0,
            "organisations": list(organisation_summaries.values()),
        }

    if not bool(config.get("use_previous_discovery", True)):
        raise StepBlocked(
            "create_or_update_leads has no explicit target and "
            "use_previous_discovery is disabled."
        )
    artifact = latest_artifact(
        execution,
        (WorkflowActionType.DISCOVER_COMPANIES.value,),
    )
    results = artifact.get("results") if isinstance(artifact, dict) else None
    if not isinstance(results, list) or not results:
        raise StepBlocked(
            "create_or_update_leads requires prior company discovery results "
            "or an explicit lead target."
        )

    lead_ids: list[str] = []
    created_count = updated_count = skipped_count = 0

    def append_lead(lead: WorkspaceLead) -> None:
        text = str(lead.id)
        if text not in lead_ids:
            lead_ids.append(text)
        remember_org(db, lead)

    for item in results:
        if not isinstance(item, dict):
            continue
        existing_id = uuid_text(item.get("existing_lead_id"))
        if existing_id is not None:
            existing = db.get(WorkspaceLead, uuid.UUID(existing_id))
            if existing is None or existing.workspace_id != execution.workspace_id:
                raise StepBlocked(
                    "The discovered workspace lead is no longer available in "
                    "this workspace."
                )
            if update_existing(existing):
                updated_count += 1
            else:
                skipped_count += 1
            append_lead(existing)
            continue
        source_id = item.get("source_id")
        source_record_id = item.get("source_record_id")
        if not source_id or not source_record_id:
            raise StepBlocked("A previous discovery result is malformed.")
        try:
            converted = discovery.convert_discovery_result(
                db,
                workspace_id=execution.workspace_id,
                request=DiscoveryConvertRequest(
                    source_id=as_uuid(source_id, field="source_id"),
                    source_record_id=str(source_record_id),
                    notes=config.get("notes"),
                ),
                actor_user_id=actor_user_id,
            )
            created_count += 1
            lead = db.get(WorkspaceLead, converted.lead.id)
            if lead is not None:
                append_lead(lead)
            else:
                organisation_summaries[str(converted.organisation.id)] = {
                    "organisation_id": str(converted.organisation.id),
                    "name": converted.organisation.name,
                }
                lead_ids.append(str(converted.lead.id))
            continue
        except DuplicateRecordError as exc:
            matched_lead: WorkspaceLead | None = None
            matched_org: Organisation | None = None
            for candidate in exc.candidates or []:
                candidate_id = uuid_text(candidate.get("id"))
                if candidate_id is None:
                    continue
                uid = uuid.UUID(candidate_id)
                lead = db.get(WorkspaceLead, uid)
                if lead is not None and lead.workspace_id == execution.workspace_id:
                    matched_lead = lead
                    break
                organisation = db.get(Organisation, uid)
                if (
                    organisation is not None
                    and organisation.owner_workspace_id == execution.workspace_id
                    and matched_org is None
                ):
                    matched_org = organisation
            if matched_lead is not None:
                if update_existing(matched_lead):
                    updated_count += 1
                else:
                    skipped_count += 1
                append_lead(matched_lead)
                continue
            if matched_org is not None:
                try:
                    lead = leads.create_lead(
                        db,
                        workspace_id=execution.workspace_id,
                        payload=_lead_create_payload(
                            config,
                            display_name=matched_org.name,
                            organisation_id=matched_org.id,
                            allow_duplicate=False,
                        ),
                        actor_user_id=actor_user_id,
                    )
                    created_count += 1
                    append_lead(lead)
                    continue
                except DuplicateRecordError as inner:
                    resolved = None
                    for candidate in inner.candidates or []:
                        candidate_id = uuid_text(candidate.get("id"))
                        if candidate_id is None:
                            continue
                        existing = db.get(WorkspaceLead, uuid.UUID(candidate_id))
                        if existing is not None and existing.workspace_id == execution.workspace_id:
                            resolved = existing
                            break
                    if resolved is None:
                        raise StepBlocked(
                            "Could not create a lead for discovered organisation "
                            f"'{matched_org.name}': {inner}"
                        ) from inner
                    if update_existing(resolved):
                        updated_count += 1
                    else:
                        skipped_count += 1
                    append_lead(resolved)
                    continue
            raise StepBlocked(
                f"Discovery result could not be converted to a workspace lead: {exc}"
            ) from exc

    if not lead_ids:
        raise StepBlocked(
            "No workspace leads were created, matched or updated from "
            "discovery results."
        )
    return {
        "lead_ids": lead_ids,
        "created_count": created_count,
        "updated_count": updated_count,
        "skipped_count": skipped_count,
        "organisations": list(organisation_summaries.values()),
    }


def _qualify_leads(
    db: Session,
    *,
    execution: Any,
    step: Any,
    workflow: Any,
    trigger_payload: dict[str, Any],
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> dict[str, Any]:
    config = step.config or {}
    explicit = bool(config.get("lead_ids"))
    raw_ids = config.get("lead_ids") or context_lead_ids(execution)
    if not raw_ids:
        raise StepBlocked(
            "qualify_leads requires lead_ids or leads from a preceding step."
        )
    seen: list[uuid.UUID] = []
    for item in raw_ids:
        uid = as_uuid(item, field="lead_ids")
        if uid not in seen:
            seen.append(uid)
    evaluated: list[dict[str, Any]] = []
    qualified_ids: list[str] = []
    for lead_id in seen:
        lead = db.get(WorkspaceLead, lead_id)
        if (
            lead is None
            or lead.workspace_id != execution.workspace_id
            or lead.archived_at is not None
        ):
            if explicit:
                raise StepBlocked(
                    f"Workspace lead {lead_id} was not found in this workspace."
                )
            continue
        response = assessment.assess_lead(
            db,
            workspace_id=execution.workspace_id,
            lead=lead,
        )
        assessment_data = response.assessment
        fit = assessment_data.icp_fit
        matched = [
            criterion.key
            for criterion in assessment_data.criteria
            if criterion.status == "match"
        ]
        mismatched = [
            criterion.key
            for criterion in assessment_data.criteria
            if criterion.status == "mismatch"
        ]
        unknown = [
            criterion.key
            for criterion in assessment_data.criteria
            if criterion.status in {"unknown", "unsupported"}
        ]
        if fit == "limited_match":
            qualification_status = QualificationStatus.QUALIFIED
            qualified_ids.append(str(lead.id))
        elif fit == "mismatch":
            qualification_status = QualificationStatus.UNQUALIFIED
        else:
            qualification_status = QualificationStatus.NEEDS_REVIEW
        payload = LeadQualify(
            qualification_status=qualification_status,
            qualification_method=QualificationMethod.RULE_BASED,
            qualification_reason=(
                f"ICP fit assessed as '{fit}' "
                f"({assessment_data.matched_count} matched, "
                f"{assessment_data.mismatched_count} mismatched, "
                f"{assessment_data.unknown_count} unknown)."
            ),
            icp_id=assessment_data.icp_id,
            matched_criteria=matched,
            unknown_criteria=unknown,
            mismatched_criteria=mismatched,
        )
        updated = leads.qualify_lead(
            db,
            workspace_id=execution.workspace_id,
            lead=lead,
            payload=payload,
            actor_user_id=actor_user_id,
        )
        evaluated.append(
            {
                "lead_id": str(updated.id),
                "icp_fit": fit,
                "qualification_status": updated.qualification_status.value,
                "matched_count": assessment_data.matched_count,
                "mismatched_count": assessment_data.mismatched_count,
            }
        )
    require_icp_fit = bool(config.get("require_icp_fit", True))
    if require_icp_fit and not qualified_ids:
        raise StepBlocked(
            "No leads qualified against the active ICP "
            f"({len(evaluated)} lead(s) assessed)."
        )
    return {
        "lead_ids": [item["lead_id"] for item in evaluated],
        "qualified_lead_ids": qualified_ids,
        "evaluated": evaluated,
        "qualified_count": len(qualified_ids),
        "require_icp_fit": require_icp_fit,
    }


def _prepare_campaign_drafts(
    db: Session,
    *,
    execution: Any,
    step: Any,
    workflow: Any,
    trigger_payload: dict[str, Any],
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> dict[str, Any]:
    config = step.config or {}
    step_key = _step_key(step)
    progress = _progress(execution, step_key)

    campaign_id_text = config.get("campaign_id") or progress.get("campaign_id")
    if campaign_id_text:
        campaign_id = as_uuid(campaign_id_text, field="campaign_id")
        campaign = db.get(OutreachCampaign, campaign_id)
        if campaign is None or campaign.workspace_id != execution.workspace_id:
            raise StepBlocked("Campaign not found in this workspace.")
    else:
        configured_name = config.get("campaign_name") or (
            f"{getattr(workflow, 'name', 'Workflow')} draft"[:200]
        )
        campaign = outreach.create_campaign(
            db,
            workspace_id=execution.workspace_id,
            payload=CampaignCreate(
                name=str(configured_name)[:200],
                description=config.get("campaign_description")
                or getattr(workflow, "description", None),
            ),
            actor_user_id=actor_user_id,
            actor_membership_id=actor_membership_id,
        )
        campaign_id = campaign.id
        _checkpoint_progress(
            db,
            execution,
            step_key,
            {"campaign_id": str(campaign_id)},
        )
        campaign = db.get(OutreachCampaign, campaign_id)

    if config.get("sender_account_id"):
        sender_account_id = as_uuid(
            config["sender_account_id"], field="sender_account_id"
        )
        if campaign.sender_account_id != sender_account_id:
            campaign = outreach.assign_sender_account(
                db,
                campaign=campaign,
                sender_account_id=sender_account_id,
                actor_user_id=actor_user_id,
                actor_membership_id=actor_membership_id,
            )

    targets: list[tuple[uuid.UUID, uuid.UUID | None]] = []
    seen_contacts: set[uuid.UUID] = set()

    def add_target(
        contact_id: uuid.UUID,
        workspace_lead_id: uuid.UUID | None,
    ) -> None:
        if contact_id in seen_contacts:
            return
        seen_contacts.add(contact_id)
        targets.append((contact_id, workspace_lead_id))

    lead_config = config.get("recipient_lead_ids")
    contact_config = config.get("recipient_contact_ids") or []
    if lead_config:
        target_lead_texts = list(lead_config)
    elif contact_config:
        target_lead_texts = []
    elif bool(config.get("use_qualified_leads", True)):
        target_lead_texts = context_qualified_lead_ids(execution)
        if not target_lead_texts:
            target_lead_texts = context_lead_ids(execution)
    else:
        target_lead_texts = []

    for lead_text in target_lead_texts:
        lead_id = as_uuid(lead_text, field="recipient_lead_ids")
        lead = db.get(WorkspaceLead, lead_id)
        if (
            lead is None
            or lead.workspace_id != execution.workspace_id
            or lead.archived_at is not None
        ):
            raise StepBlocked(
                f"Workspace lead {lead_id} was not found in this workspace."
            )
        if lead.contact_id is None:
            if lead_config:
                raise StepBlocked(
                    f"Lead '{lead.display_name}' has no contact and cannot be "
                    "used as a campaign recipient."
                )
            continue
        add_target(lead.contact_id, lead.id)
    for contact_text in contact_config:
        contact_id = as_uuid(contact_text, field="recipient_contact_ids")
        contact = db.get(Contact, contact_id)
        if contact is None or contact.owner_workspace_id != execution.workspace_id:
            raise StepBlocked(
                f"Contact {contact_id} was not found in this workspace."
            )
        add_target(contact_id, None)
    if not targets:
        raise StepBlocked(
            "prepare_campaign_drafts found no qualified leads with a contact "
            "to add as campaign recipients."
        )

    included_recipients: list[CampaignRecipient] = []
    recipient_ids: list[str] = []
    excluded_reasons: list[str] = []
    for contact_id, workspace_lead_id in targets:
        try:
            recipient = outreach.add_recipient(
                db,
                campaign=campaign,
                payload=RecipientCreate(
                    contact_id=contact_id,
                    workspace_lead_id=workspace_lead_id,
                ),
                actor_user_id=actor_user_id,
                actor_membership_id=actor_membership_id,
            )
        except CampaignRecipientConflict:
            recipient = db.scalar(
                select(CampaignRecipient).where(
                    CampaignRecipient.campaign_id == campaign_id,
                    CampaignRecipient.contact_id == contact_id,
                )
            )
            if recipient is None:
                raise StepBlocked(
                    "A campaign recipient conflict could not be resolved."
                ) from None
        campaign = db.get(OutreachCampaign, campaign_id)
        if recipient.status == CampaignRecipientStatus.EXCLUDED:
            excluded_reasons.append(
                f"{recipient.recipient_name}: "
                f"{recipient.exclusion_reason or 'excluded'}"
            )
            continue
        included_recipients.append(recipient)
        recipient_ids.append(str(recipient.id))

    if not included_recipients:
        detail = "; ".join(excluded_reasons[:3]) or "all recipients excluded"
        raise StepBlocked(f"All campaign recipients were excluded: {detail}")

    subject_template = config.get("subject")
    body_template = config.get("body")
    if not subject_template or not body_template:
        raise StepBlocked(
            "prepare_campaign_drafts requires non-empty subject and body "
            "message templates."
        )
    body_format = CampaignMessageFormat(str(config.get("body_format") or "plain_text"))
    campaign = db.get(OutreachCampaign, campaign_id)
    sender = (
        db.get(SenderAccount, campaign.sender_account_id)
        if campaign.sender_account_id is not None
        else None
    )
    draft_ids: list[str] = []
    for recipient in included_recipients:
        recipient = db.get(CampaignRecipient, recipient.id)
        if recipient is None:
            raise StepBlocked("Campaign recipient disappeared during preparation.")
        contact = db.get(Contact, recipient.contact_id)
        if contact is None:
            raise StepBlocked(
                "A campaign recipient contact is no longer available."
            )
        values = {
            "first_name": contact.first_name or "",
            "last_name": contact.last_name or "",
            "full_name": contact.full_name or "",
            "recipient_name": recipient.recipient_name or "",
            "job_title": contact.job_title or contact.title or "",
            "department": contact.department or "",
            "email": recipient.email or "",
            "organisation_name": recipient.organisation_name or "",
            "campaign_name": campaign.name or "",
            "sender_name": (sender.from_name or "") if sender is not None else "",
        }
        subject = " ".join(
            followups.render_template(str(subject_template), values=values).split()
        )
        body = followups.render_template(str(body_template), values=values).strip()
        if not subject:
            raise StepBlocked(
                "Rendered campaign draft subject is empty for recipient "
                f"{recipient.recipient_name}."
            )
        if not body:
            raise StepBlocked(
                "Rendered campaign draft body is empty for recipient "
                f"{recipient.recipient_name}."
            )
        draft = outreach.upsert_message_draft(
            db,
            campaign=campaign,
            recipient=recipient,
            payload=MessageDraftUpsert(
                subject=subject,
                body=body,
                body_format=body_format,
                status=CampaignMessageStatus.READY,
            ),
            actor_user_id=actor_user_id,
            actor_membership_id=actor_membership_id,
        )
        draft_ids.append(str(draft.id))
        campaign = db.get(OutreachCampaign, campaign_id)
    return {
        "campaign_id": str(campaign_id),
        "campaign_name": campaign.name if campaign is not None else None,
        "campaign_revision": campaign.revision if campaign is not None else None,
        "recipient_ids": recipient_ids,
        "recipient_count": len(recipient_ids),
        "draft_ids": draft_ids,
        "draft_count": len(draft_ids),
        "excluded_count": len(excluded_reasons),
        "excluded_reasons": excluded_reasons[:10],
    }


def _submit_campaign(
    db: Session,
    *,
    execution: Any,
    step: Any,
    workflow: Any,
    trigger_payload: dict[str, Any],
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> dict[str, Any]:
    campaign = _campaign_for_step(
        db,
        execution=execution,
        step=step,
        trigger_payload=trigger_payload,
    )
    submitted = outreach.submit_campaign(
        db,
        campaign=campaign,
        actor_user_id=actor_user_id,
        actor_membership_id=actor_membership_id,
    )
    submitted = db.get(OutreachCampaign, submitted.id)
    if submitted is None:
        raise StepBlocked("Campaign disappeared after submission.")
    return {
        "campaign_id": str(submitted.id),
        "campaign_revision": submitted.revision,
        "status": submitted.status.value,
    }


def _execute_campaign(
    db: Session,
    *,
    execution: Any,
    step: Any,
    workflow: Any,
    trigger_payload: dict[str, Any],
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> dict[str, Any]:
    campaign = _campaign_for_step(
        db,
        execution=execution,
        step=step,
        trigger_payload=trigger_payload,
    )
    settings = get_settings()
    if settings.email_delivery_global_stop:
        raise StepBlocked("Global email delivery emergency stop is enabled.")
    workspace_settings = db.scalar(
        select(WorkspaceDeliverySettings).where(
            WorkspaceDeliverySettings.workspace_id == execution.workspace_id
        )
    )
    if workspace_settings is not None and workspace_settings.emergency_stop:
        raise StepBlocked("Workspace email delivery emergency stop is enabled.")
    campaign_id = campaign.id
    campaign_revision = campaign.revision
    activated = email_delivery.activate_campaign(
        db,
        campaign=campaign,
        actor_user_id=actor_user_id,
        actor_membership_id=actor_membership_id,
    )
    return {
        "campaign_id": str(campaign_id),
        "campaign_revision": campaign_revision,
        "campaign_execution_id": str(activated.id),
        "status": "active",
    }


def _flag_review(
    db: Session,
    *,
    execution: Any,
    step: Any,
    workflow: Any,
    trigger_payload: dict[str, Any],
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> dict[str, Any]:
    config = step.config or {}
    reason = str(config.get("reason") or "Human review is required.").strip()
    result: dict[str, Any] = {"reason": reason}
    if config.get("suggested_next_action"):
        result["suggested_next_action"] = str(config["suggested_next_action"])
    raise StepNeedsReview(reason, result)


_HANDLERS = {
    WorkflowActionType.DISCOVER_COMPANIES.value: _discover_companies,
    WorkflowActionType.DISCOVER_PEOPLE.value: _discover_people,
    WorkflowActionType.CREATE_OR_UPDATE_LEADS.value: _create_or_update_leads,
    WorkflowActionType.QUALIFY_LEADS.value: _qualify_leads,
    WorkflowActionType.PREPARE_CAMPAIGN_DRAFTS.value: _prepare_campaign_drafts,
    WorkflowActionType.SUBMIT_CAMPAIGN.value: _submit_campaign,
    WorkflowActionType.EXECUTE_CAMPAIGN.value: _execute_campaign,
    WorkflowActionType.FLAG_REVIEW.value: _flag_review,
}


def execute_step_action(
    db: Session,
    *,
    execution: Any,
    step: Any,
    workflow: Any,
    trigger_payload: dict[str, Any],
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> dict[str, Any]:
    handler = _HANDLERS.get(str(step.action_type))
    if handler is None:
        raise StepBlocked(
            f"Unsupported workflow action '{step.action_type}'."
        )
    return handler(
        db,
        execution=execution,
        step=step,
        workflow=workflow,
        trigger_payload=trigger_payload,
        actor_user_id=actor_user_id,
        actor_membership_id=actor_membership_id,
    )
