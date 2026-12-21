from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.discovery.base import NormalisedCompany
from app.models.audit import AuditEvent
from app.models.enums import (
    AuditEventType,
    ConfidenceLevel,
    SourceAccessMethod,
    SourceLicenceStatus,
    SourceStatus,
    SourceType,
    WorkspaceRole,
)
from app.models.icp import ICPProfile
from app.models.intelligence import DataSource, Organisation, SourceObservation
from app.models.lead import WorkspaceLead
from app.services import assessment
from app.services.workspace import add_membership


def make_icp(db, workspace_id, **overrides):
    values = {
        "target_countries": ["GB"],
        "target_industries": ["SaaS"],
        "company_size_ranges": ["51-100"],
        "target_regions": ["Europe"],
        "intent_signals": ["hiring"],
    }
    values.update(overrides)
    icp = ICPProfile(workspace_id=workspace_id, is_primary=True, **values)
    db.add(icp)
    db.commit()
    db.refresh(icp)
    return icp


def make_company(**overrides):
    values = {
        "source_record_id": "549300TESTLEI00000001",
        "legal_name": "Acme Holdings Ltd",
        "country": "GB",
        "jurisdiction": "GB",
        "registration_number": "12345678",
        "legal_form": "TEST",
        "organisation_status": "ACTIVE",
        "registration_status": "ISSUED",
        "confidence": "high",
    }
    values.update(overrides)
    return NormalisedCompany(**values)


def make_source(db, *, workspace_id=None):
    source = DataSource(
        owner_workspace_id=workspace_id,
        name="Test source",
        source_type=SourceType.OFFICIAL_API,
        status=SourceStatus.ACTIVE,
        licence_status=SourceLicenceStatus.APPROVED,
        commercial_use_allowed=True,
        permitted_fields=["industry"],
        access_method=SourceAccessMethod.API,
        licence_reference="CC0",
        attribution_requirements="Test attribution",
    )
    db.add(source)
    db.commit()
    db.refresh(source)
    return source


def test_country_match_is_limited_not_perfect(db, make_workspace):
    workspace, _, _ = make_workspace(name="Assessment", slug="assessment")
    icp = make_icp(db, workspace.id)
    result = assessment.assess_subject(
        assessment.subject_from_discovery(make_company()),
        icp,
    )
    assert result.icp_fit == "limited_match"
    assert result.matched_count == 1
    assert result.mismatched_count == 0
    assert result.unknown_count == 0
    assert result.unsupported_count >= 3
    assert result.evidence_completeness == "partial"
    assert result.buying_intent == "unknown"
    assert result.recommendation == "verify_operational_location"
    assert result.identity_confidence == "high"
    country = next(
        criterion for criterion in result.criteria if criterion.key == "country_jurisdiction"
    )
    assert country.status == "match"
    industry = next(
        criterion for criterion in result.criteria if criterion.key == "industry"
    )
    assert industry.status == "unsupported"
    size = next(
        criterion for criterion in result.criteria if criterion.key == "company_size"
    )
    assert size.status == "unsupported"


def test_country_mismatch_is_explicit(db, make_workspace):
    workspace, _, _ = make_workspace(name="Mismatch", slug="assessment-mismatch")
    icp = make_icp(db, workspace.id)
    result = assessment.assess_subject(
        assessment.subject_from_discovery(
            make_company(country="US", jurisdiction="US-CA")
        ),
        icp,
    )
    assert result.icp_fit == "mismatch"
    assert result.mismatched_count == 1
    assert result.recommendation == "review_mismatch"


def test_missing_country_is_unknown_not_match(db, make_workspace):
    workspace, _, _ = make_workspace(name="Unknown", slug="assessment-unknown")
    icp = make_icp(db, workspace.id)
    result = assessment.assess_subject(
        assessment.subject_from_discovery(
            make_company(country=None, jurisdiction=None)
        ),
        icp,
    )
    country = next(
        criterion for criterion in result.criteria if criterion.key == "country_jurisdiction"
    )
    assert country.status == "unknown"
    assert result.matched_count == 0
    assert result.icp_fit == "insufficient_evidence"
    assert result.recommendation in {"verify_identity", "collect_more_evidence"}


def test_excluded_country_is_mismatch(db, make_workspace):
    workspace, _, _ = make_workspace(name="Excluded", slug="assessment-excluded")
    icp = make_icp(db, workspace.id, excluded_countries=["GB"])
    result = assessment.assess_subject(
        assessment.subject_from_discovery(make_company()),
        icp,
    )
    excluded = next(
        criterion for criterion in result.criteria if criterion.key == "excluded_countries"
    )
    assert excluded.status == "mismatch"
    assert result.icp_fit == "mismatch"


def test_no_primary_icp_is_not_configured(db, make_workspace):
    workspace, _, _ = make_workspace(name="No ICP", slug="no-icp-assessment")
    result = assessment.assess_subject(
        assessment.subject_from_discovery(make_company()),
        None,
    )
    assert result.icp_fit == "not_configured"
    assert result.recommendation == "configure_icp"
    assert result.buying_intent == "unknown"


def test_lead_manual_industry_without_observation_is_unknown(db, make_workspace):
    workspace, _, _ = make_workspace(name="Manual Industry", slug="manual-industry")
    make_icp(db, workspace.id)
    organisation = Organisation(
        owner_workspace_id=workspace.id,
        name="Acme Holdings Ltd",
        normalized_name="acme holdings",
        country="GB",
        registration_jurisdiction="GB",
        registration_number="12345678",
        industry="SaaS",
    )
    db.add(organisation)
    db.commit()
    db.refresh(organisation)
    lead = WorkspaceLead(
        workspace_id=workspace.id,
        organisation_id=organisation.id,
        display_name=organisation.name,
    )
    db.add(lead)
    db.commit()
    db.refresh(lead)

    result = assessment.assess_lead(
        db,
        workspace_id=workspace.id,
        lead=lead,
    ).assessment
    industry = next(
        criterion for criterion in result.criteria if criterion.key == "industry"
    )
    assert industry.status == "unknown"
    assert "no source observation" in industry.explanation


def test_lead_industry_with_observation_is_evidence_backed(db, make_workspace):
    workspace, _, _ = make_workspace(name="Observed Industry", slug="observed-industry")
    make_icp(db, workspace.id)
    source = make_source(db)
    organisation = Organisation(
        owner_workspace_id=workspace.id,
        name="Acme Holdings Ltd",
        normalized_name="acme holdings",
        country="GB",
        registration_jurisdiction="GB",
        registration_number="12345678",
        industry="SaaS",
    )
    db.add(organisation)
    db.commit()
    db.refresh(organisation)
    observation = SourceObservation(
        owner_workspace_id=workspace.id,
        data_source_id=source.id,
        entity_type="organisation",
        organisation_id=organisation.id,
        source_record_id="record-1",
        access_method=SourceAccessMethod.API,
        retrieved_at=datetime.now(timezone.utc),
        confidence=ConfidenceLevel.HIGH,
        field_name="industry",
        field_value="SaaS",
    )
    db.add(observation)
    lead = WorkspaceLead(
        workspace_id=workspace.id,
        organisation_id=organisation.id,
        display_name=organisation.name,
    )
    db.add(lead)
    db.commit()
    db.refresh(lead)

    result = assessment.assess_lead(
        db,
        workspace_id=workspace.id,
        lead=lead,
    ).assessment
    industry = next(
        criterion for criterion in result.criteria if criterion.key == "industry"
    )
    assert industry.status == "match"
    assert industry.evidence_backed is True
    assert industry.evidence is not None


def test_stale_source_evidence_is_marked_stale(db, make_workspace):
    workspace, _, _ = make_workspace(name="Stale", slug="assessment-stale")
    stale = datetime.now(timezone.utc) - timedelta(days=500)
    result = assessment.assess_subject(
        assessment.subject_from_discovery(
            make_company(source_updated_at=stale, retrieved_at=stale)
        ),
        make_icp(db, workspace.id),
    )
    assert result.source_freshness == "stale"


def test_lead_assessment_endpoint_and_permissions(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(name="Lead Assessment", slug="lead-assessment")
    make_icp(db, workspace.id)
    organisation = Organisation(
        owner_workspace_id=workspace.id,
        name="Acme Holdings Ltd",
        normalized_name="acme holdings",
        country="GB",
        registration_jurisdiction="GB",
        registration_number="12345678",
    )
    db.add(organisation)
    db.commit()
    db.refresh(organisation)
    lead = WorkspaceLead(
        workspace_id=workspace.id,
        organisation_id=organisation.id,
        display_name=organisation.name,
    )
    db.add(lead)
    db.commit()
    db.refresh(lead)
    authenticate_as(owner)

    response = client.get(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead.id}/assessment"
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["lead_id"] == str(lead.id)
    assert body["assessment"]["icp_fit"] == "limited_match"
    assert body["assessment"]["buying_intent"] == "unknown"

    analyst = make_user(email="assessment-analyst@example.com")
    add_membership(db, workspace=workspace, user=analyst, role=WorkspaceRole.ANALYST)
    authenticate_as(analyst)
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace.id}/leads/{lead.id}/assessment"
        ).status_code
        == 200
    )

    viewer = make_user(email="assessment-viewer@example.com")
    add_membership(db, workspace=workspace, user=viewer, role=WorkspaceRole.VIEWER)
    authenticate_as(viewer)
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace.id}/leads/{lead.id}/assessment"
        ).status_code
        == 403
    )


def test_qualification_audit_contains_previous_and_new_status(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Qualification Audit", slug="qual-audit")
    organisation = Organisation(
        owner_workspace_id=workspace.id,
        name="Audit Co",
        normalized_name="audit co",
    )
    db.add(organisation)
    db.commit()
    db.refresh(organisation)
    lead = WorkspaceLead(
        workspace_id=workspace.id,
        organisation_id=organisation.id,
        display_name=organisation.name,
    )
    db.add(lead)
    db.commit()
    db.refresh(lead)
    authenticate_as(owner)

    response = client.post(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead.id}/qualify",
        json={
            "qualification_status": "qualified",
            "qualification_method": "manual",
            "qualification_reason": "Manual review completed.",
            "matched_criteria": ["Country: GB"],
        },
    )
    assert response.status_code == 200, response.text
    db.expire_all()
    event = db.scalar(
        select(AuditEvent)
        .where(AuditEvent.event_type == AuditEventType.LEAD_QUALIFIED.value)
        .order_by(AuditEvent.created_at.desc())
    )
    assert event is not None
    assert event.event_data["previous_status"] == "unreviewed"
    assert event.event_data["new_status"] == "qualified"
    assert event.event_data["matched_count"] == 1
