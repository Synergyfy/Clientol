from __future__ import annotations

import uuid
from datetime import datetime, timezone

from app.models.enums import (
    ConfidenceLevel,
    EmailVerificationStatus,
    LeadStatus,
    SourceAccessMethod,
    SourceLicenceStatus,
    SourceStatus,
    SourceType,
    WorkspaceRole,
)
from app.models.icp import ICPProfile
from app.models.intelligence import (
    Contact,
    DataSource,
    Organisation,
    SourceObservation,
)
from app.models.lead import WorkspaceLead
from app.services.workspace import add_membership


def _seed_lead_with_provenance(db, workspace_id: uuid.UUID):
    icp = ICPProfile(
        workspace_id=workspace_id,
        name="UK Fintech ICP",
        is_primary=True,
        target_countries=["GB"],
        target_industries=["Financial Infrastructure"],
        target_seniority_levels=["VP-Level"],
        target_departments=["Engineering"],
    )
    org = Organisation(
        owner_workspace_id=workspace_id,
        name="FinScale Ltd",
        normalized_name="finscale ltd",
        normalized_domain="finscale.io",
        country="GB",
        industry="Financial Infrastructure",
        registration_number="12345678",
        registration_jurisdiction="GB",
    )
    contact = Contact(
        owner_workspace_id=workspace_id,
        full_name="Elena Rostova",
        normalized_name="elena rostova",
        email="elena@finscale.io",
        normalized_email="elena@finscale.io",
        email_verification_status=EmailVerificationStatus.VERIFIED,
        seniority="VP-Level",
        department="Engineering",
    )
    source = DataSource(
        name="UK Companies House",
        source_type=SourceType.OFFICIAL_API,
        status=SourceStatus.ACTIVE,
        licence_status=SourceLicenceStatus.APPROVED,
        commercial_use_allowed=True,
        access_method=SourceAccessMethod.API,
    )
    db.add_all([icp, org, contact, source])
    db.flush()

    obs = SourceObservation(
        owner_workspace_id=workspace_id,
        data_source_id=source.id,
        entity_type="organisation",
        organisation_id=org.id,
        source_record_id="CH-12345678",
        retrieved_at=datetime.now(timezone.utc),
        confidence=ConfidenceLevel.HIGH,
        field_name="legal_name",
        field_value="FinScale Ltd",
    )
    lead = WorkspaceLead(
        workspace_id=workspace_id,
        organisation_id=org.id,
        contact_id=contact.id,
        display_name="FinScale — Elena Rostova",
        status=LeadStatus.NEW,
    )
    db.add_all([obs, lead])
    db.commit()
    db.refresh(lead)
    return lead


def test_snapshot_extraction_and_baseline_persistence(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace()
    lead = _seed_lead_with_provenance(db, workspace.id)
    authenticate_as(owner)

    # Create snapshot
    snap_resp = client.post(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead.id}/feature-snapshots",
        json={},
    )
    assert snap_resp.status_code == 201, snap_resp.text
    snap = snap_resp.json()
    assert snap["feature_schema_version"] == "1.0.0"
    assert snap["observed_features"]["buying_intent_status"] == "unknown"
    # Raw PII must not be stored in observed_features
    assert "email" not in snap["observed_features"]
    assert "full_name" not in snap["observed_features"]
    assert "buying_intent_signals" in snap["missing_features"]
    assert len(snap["provenance_references"]) == 1
    assert snap["provenance_references"][0]["source_name"] == "UK Companies House"

    # Generate Stage 0 baseline referencing the exact snapshot
    pred_resp = client.post(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead.id}/baseline-predictions",
        json={"snapshot_id": snap["id"]},
    )
    assert pred_resp.status_code == 201, pred_resp.text
    pred = pred_resp.json()
    assert pred["prospect_feature_snapshot_id"] == snap["id"]
    assert pred["prediction_type"] == "readiness_fit_baseline"
    assert pred["probability"] is None
    assert float(pred["score_value"]) > 0
    assert pred["status"] == "generated"

    # Generating a second baseline supersedes the first without deleting it
    pred_resp_2 = client.post(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead.id}/baseline-predictions",
        json={},
    )
    assert pred_resp_2.status_code == 201
    all_preds = client.get(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead.id}/predictions"
    ).json()
    assert len(all_preds) == 2
    assert [p["status"] for p in all_preds] == ["generated", "superseded"]

    # Model registry contains baseline model
    models = client.get(f"/api/v1/workspaces/{workspace.id}/predictive-models").json()
    assert any(
        m["model_name"] == "stage0_readiness_fit_baseline" and m["status"] == "baseline"
        for m in models
    )


def test_prediction_workspace_isolation_and_permissions(
    client, db, make_workspace, make_user, authenticate_as
):
    ws_a, _, owner_a = make_workspace(name="Workspace A")
    user_b = make_user(email="ownerb@example.com")
    ws_b, _, _ = make_workspace(user=user_b, name="Workspace B")
    lead_b = _seed_lead_with_provenance(db, ws_b.id)

    viewer = make_user(email="viewer@example.com")
    add_membership(
        db,
        workspace=ws_a,
        user=viewer,
        role=WorkspaceRole.VIEWER,
        invited_by=owner_a,
    )
    analyst = make_user(email="analyst@example.com")
    add_membership(
        db,
        workspace=ws_a,
        user=analyst,
        role=WorkspaceRole.ANALYST,
        invited_by=owner_a,
    )
    db.commit()

    # Cross-workspace access denied
    authenticate_as(owner_a)
    assert (
        client.get(
            f"/api/v1/workspaces/{ws_b.id}/leads/{lead_b.id}/predictions"
        ).status_code
        == 403
    )

    # Viewer cannot read or generate predictions
    authenticate_as(viewer)
    assert (
        client.get(f"/api/v1/workspaces/{ws_a.id}/predictive-models").status_code == 403
    )

    # Analyst can read models, cannot generate snapshots
    authenticate_as(analyst)
    assert (
        client.get(f"/api/v1/workspaces/{ws_a.id}/predictive-models").status_code == 200
    )
    assert (
        client.post(
            f"/api/v1/workspaces/{ws_a.id}/leads/{uuid.uuid4()}/feature-snapshots",
            json={},
        ).status_code
        == 403
    )
