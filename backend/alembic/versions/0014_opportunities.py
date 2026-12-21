"""opportunity and commercial outcome foundation

Revision ID: 0014_opportunities
Revises: 0013_acquisition_workflows
Create Date: 2026-12-19 15:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0014_opportunities"
down_revision: Union[str, Sequence[str], None] = "0013_acquisition_workflows"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "opportunities",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("workspace_lead_id", sa.Uuid(), nullable=True),
        sa.Column("organisation_id", sa.Uuid(), nullable=True),
        sa.Column("contact_id", sa.Uuid(), nullable=True),
        sa.Column("source_conversation_id", sa.Uuid(), nullable=True),
        sa.Column("title", sa.String(length=300), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("qualification_reason", sa.Text(), nullable=True),
        sa.Column("outcome_reason", sa.Text(), nullable=True),
        sa.Column("estimated_value", sa.Numeric(precision=16, scale=2), nullable=True),
        sa.Column("currency", sa.String(length=3), nullable=True),
        sa.Column(
            "status",
            sa.Enum(
                "open",
                "qualified",
                "won",
                "lost",
                "disqualified",
                name="opportunity_status",
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default="open",
            nullable=False,
        ),
        sa.Column(
            "stage",
            sa.Enum(
                "discovery",
                "initial_contact",
                "needs_assessment",
                "proposal",
                "negotiation",
                "closed",
                name="opportunity_stage",
                native_enum=False,
                create_constraint=True,
                length=30,
            ),
            server_default="discovery",
            nullable=False,
        ),
        sa.Column("owner_membership_id", sa.Uuid(), nullable=True),
        sa.Column("created_by_membership_id", sa.Uuid(), nullable=True),
        sa.Column("confirmed_by_membership_id", sa.Uuid(), nullable=True),
        sa.Column("closed_by_membership_id", sa.Uuid(), nullable=True),
        sa.Column("qualified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("won_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("lost_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("title <> ''", name="ck_opportunities_title_not_empty"),
        sa.CheckConstraint(
            "estimated_value IS NULL OR estimated_value >= 0",
            name="ck_opportunities_estimated_value_nonnegative",
        ),
        sa.CheckConstraint(
            "currency IS NULL OR char_length(currency) = 3",
            name="ck_opportunities_currency_three_letters",
        ),
        sa.CheckConstraint(
            "NOT (won_at IS NOT NULL AND lost_at IS NOT NULL)",
            name="ck_opportunities_no_contradictory_win_loss",
        ),
        sa.CheckConstraint(
            "status <> 'won' OR (won_at IS NOT NULL AND closed_at IS NOT NULL AND stage = 'closed')",
            name="ck_opportunities_won_requires_timestamps_and_closed_stage",
        ),
        sa.CheckConstraint(
            "status <> 'lost' OR (lost_at IS NOT NULL AND closed_at IS NOT NULL AND stage = 'closed')",
            name="ck_opportunities_lost_requires_timestamps_and_closed_stage",
        ),
        sa.CheckConstraint(
            "status <> 'disqualified' OR (closed_at IS NOT NULL AND stage = 'closed')",
            name="ck_opportunities_disqualified_requires_closed_at_and_stage",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"], ["workspaces.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["workspace_lead_id"], ["workspace_leads.id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["organisation_id"], ["organisations.id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["contact_id"], ["contacts.id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["source_conversation_id"], ["conversations.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["owner_membership_id"],
            ["workspace_memberships.id"],
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["created_by_membership_id"],
            ["workspace_memberships.id"],
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["confirmed_by_membership_id"],
            ["workspace_memberships.id"],
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["closed_by_membership_id"],
            ["workspace_memberships.id"],
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_opportunities_workspace_status",
        "opportunities",
        ["workspace_id", "status"],
    )
    op.create_index(
        "ix_opportunities_workspace_stage",
        "opportunities",
        ["workspace_id", "stage"],
    )
    op.create_index(
        "ix_opportunities_workspace_created",
        "opportunities",
        ["workspace_id", "created_at"],
    )
    op.create_index(
        "ix_opportunities_lead",
        "opportunities",
        ["workspace_lead_id"],
    )
    op.create_index(
        "ix_opportunities_org",
        "opportunities",
        ["organisation_id"],
    )
    op.create_index(
        "ix_opportunities_contact",
        "opportunities",
        ["contact_id"],
    )
    op.create_index(
        "uq_opportunities_active_conversation",
        "opportunities",
        ["workspace_id", "source_conversation_id"],
        unique=True,
        postgresql_where=sa.text(
            "source_conversation_id IS NOT NULL AND status IN ('open', 'qualified')"
        ),
    )


def downgrade() -> None:
    op.drop_index("uq_opportunities_active_conversation", table_name="opportunities")
    op.drop_index("ix_opportunities_contact", table_name="opportunities")
    op.drop_index("ix_opportunities_org", table_name="opportunities")
    op.drop_index("ix_opportunities_lead", table_name="opportunities")
    op.drop_index("ix_opportunities_workspace_created", table_name="opportunities")
    op.drop_index("ix_opportunities_workspace_stage", table_name="opportunities")
    op.drop_index("ix_opportunities_workspace_status", table_name="opportunities")
    op.drop_table("opportunities")
