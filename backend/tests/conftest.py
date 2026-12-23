from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")

if not TEST_DATABASE_URL:
    pytest.exit(
        "TEST_DATABASE_URL is required (point it at an isolated PostgreSQL test database)",
        returncode=2,
    )

_database_name = TEST_DATABASE_URL.rsplit("/", 1)[-1].split("?", 1)[0]
if "test" not in _database_name.lower():
    pytest.exit(
        "TEST_DATABASE_URL must point to an isolated test database "
        "(its database name must contain 'test')",
        returncode=2,
    )

if os.environ.get("DATABASE_URL") == TEST_DATABASE_URL:
    pytest.exit(
        "TEST_DATABASE_URL must differ from DATABASE_URL",
        returncode=2,
    )

os.environ["DATABASE_URL"] = TEST_DATABASE_URL
os.environ["APP_ENV"] = "test"
os.environ["OPENAPI_DOCS_ENABLED"] = "false"
# Tests never require Redis or Celery. Point them at an unused local port so a
# developer's real services cannot be touched by accident.
os.environ["REDIS_URL"] = "redis://127.0.0.1:63999/0"
os.environ["CELERY_BROKER_URL"] = "redis://127.0.0.1:63999/1"
os.environ["CELERY_RESULT_BACKEND"] = "redis://127.0.0.1:63999/2"

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.auth.provider import (  # noqa: E402
    ExternalIdentityClaims,
    get_identity_provider,
)
from app.db.session import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models.enums import UserStatus  # noqa: E402
from app.models.user import User  # noqa: E402
from app.models.workspace import Workspace, WorkspaceMembership  # noqa: E402
from app.services.identity import (  # noqa: E402
    create_user,
    link_external_identity,
)
from app.services.workspace import create_workspace  # noqa: E402

_TABLES = (
    "prospect_search_logs",
    "audit_events",
    "prospect_predictions",
    "prospect_feature_snapshots",
    "predictive_model_versions",
    "opportunities",
    "workflow_plan_proposals",
    "workflow_step_executions",
    "workflow_executions",
    "workflow_steps",
    "workflow_revisions",
    "workspace_workflows",
    "campaign_follow_up_runs",
    "campaign_follow_up_progressions",
    "campaign_follow_up_steps",
    "reply_classifications",
    "conversation_messages",
    "conversations",
    "delivery_attempts",
    "campaign_executions",
    "workspace_delivery_settings",
    "campaign_message_drafts",
    "campaign_approvals",
    "campaign_recipients",
    "contact_suppressions",
    "outreach_campaigns",
    "sender_accounts",
    "inbound_messages",
    "mailbox_accounts",
    "source_observations",
    "workspace_leads",
    "contact_organisations",
    "data_sources",
    "contacts",
    "organisations",
    "workspace_memberships",
    "external_identities",
    "workspaces",
    "users",
)


class FakeIdentityProvider:
    def __init__(self, claims: ExternalIdentityClaims | None) -> None:
        self.claims = claims

    def authenticate(self, request: object) -> ExternalIdentityClaims | None:
        return self.claims


@pytest.fixture(scope="session", autouse=True)
def migrated_database() -> None:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    command.upgrade(config, "head")
    yield


@pytest.fixture(autouse=True)
def clean_database(migrated_database: None) -> None:
    with engine.begin() as connection:
        connection.execute(
            text(f"TRUNCATE TABLE {', '.join(_TABLES)} RESTART IDENTITY CASCADE")
        )
    yield


@pytest.fixture()
def db(clean_database: None):
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def clear_dependency_overrides():
    yield
    app.dependency_overrides.clear()


@pytest.fixture()
def make_user(db):
    def _make_user(
        *,
        email: str = "owner@example.com",
        display_name: str = "Workspace Owner",
        status: UserStatus = UserStatus.ACTIVE,
    ) -> User:
        return create_user(
            db,
            email=email,
            display_name=display_name,
            status=status,
        )

    return _make_user


@pytest.fixture()
def make_workspace(db, make_user):
    def _make_workspace(
        *,
        user: User | None = None,
        name: str = "Acme Growth Labs",
        slug: str | None = None,
    ) -> tuple[Workspace, WorkspaceMembership, User]:
        owner = user or make_user()
        workspace, membership = create_workspace(
            db,
            user=owner,
            name=name,
            slug=slug,
        )
        return workspace, membership, owner

    return _make_workspace


@pytest.fixture()
def authenticate_as(db):
    def _authenticate_as(user: User, *, provider: str = "test"):
        subject = f"subject-{user.id}"
        link_external_identity(
            db,
            user=user,
            provider=provider,
            provider_subject=subject,
        )
        claims = ExternalIdentityClaims(
            provider=provider,
            subject=subject,
            email=user.email,
            display_name=user.display_name,
            email_verified=True,
        )
        app.dependency_overrides[get_identity_provider] = (
            lambda: FakeIdentityProvider(claims)
        )
        return claims

    return _authenticate_as


@pytest.fixture()
def authenticate_unknown():
    def _authenticate_unknown(*, subject: str = "unlinked-subject") -> None:
        claims = ExternalIdentityClaims(
            provider="test",
            subject=subject,
            email="unknown@example.com",
            display_name="Unknown",
            email_verified=False,
        )
        app.dependency_overrides[get_identity_provider] = (
            lambda: FakeIdentityProvider(claims)
        )

    return _authenticate_unknown


@pytest.fixture()
def authenticate_claims():
    def _authenticate_claims(claims: ExternalIdentityClaims) -> None:
        app.dependency_overrides[get_identity_provider] = (
            lambda: FakeIdentityProvider(claims)
        )

    return _authenticate_claims
