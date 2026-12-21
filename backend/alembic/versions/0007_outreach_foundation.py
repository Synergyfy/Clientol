"""outreach foundation

Revision ID: 0007_outreach_foundation
Revises: 0006_company_identity
Create Date: 2026-12-05 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = '0007_outreach_foundation'
down_revision: Union[str, Sequence[str], None] = '0006_company_identity'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'outreach_campaigns',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column(
            'status',
            sa.Enum(
                'draft',
                'in_review',
                'approved',
                'scheduled',
                'active',
                'paused',
                'completed',
                'cancelled',
                name='campaign_status',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='draft',
            nullable=False,
        ),
        sa.Column(
            'channel',
            sa.Enum(
                'email',
                name='campaign_channel',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='email',
            nullable=False,
        ),
        sa.Column('revision', sa.Integer(), server_default=sa.text('1'), nullable=False),
        sa.Column('created_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column('updated_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column('submitted_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('approved_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('paused_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('cancelled_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.Column(
            'updated_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.CheckConstraint(
            "name <> ''",
            name=op.f('ck_outreach_campaigns_name_not_empty'),
        ),
        sa.CheckConstraint(
            'revision >= 1',
            name=op.f('ck_outreach_campaigns_revision_positive'),
        ),
        sa.ForeignKeyConstraint(
            ['created_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_outreach_campaigns_created_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['updated_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_outreach_campaigns_updated_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_outreach_campaigns_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_outreach_campaigns')),
    )
    op.create_index(
        'ix_outreach_campaigns_workspace_status',
        'outreach_campaigns',
        ['workspace_id', 'status'],
        unique=False,
    )
    op.create_index(
        'ix_outreach_campaigns_workspace_created',
        'outreach_campaigns',
        ['workspace_id', 'created_at'],
        unique=False,
    )

    op.create_table(
        'campaign_recipients',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('campaign_id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('contact_id', sa.Uuid(), nullable=False),
        sa.Column('workspace_lead_id', sa.Uuid(), nullable=True),
        sa.Column('email', sa.String(length=320), nullable=False),
        sa.Column('normalized_email', sa.String(length=320), nullable=False),
        sa.Column('recipient_name', sa.String(length=300), nullable=False),
        sa.Column('organisation_name', sa.String(length=300), nullable=True),
        sa.Column(
            'email_verification_status',
            sa.Enum(
                'unknown',
                'unverified',
                'verified',
                'risky',
                'invalid',
                name='email_verification_status',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='unknown',
            nullable=False,
        ),
        sa.Column('consent_status', sa.String(length=50), server_default='not_recorded', nullable=False),
        sa.Column(
            'status',
            sa.Enum(
                'pending_review',
                'approved',
                'excluded',
                'queued',
                'sent',
                'failed',
                'replied',
                'opted_out',
                name='campaign_recipient_status',
                native_enum=False,
                create_constraint=True,
                length=30,
            ),
            server_default='pending_review',
            nullable=False,
        ),
        sa.Column('exclusion_reason', sa.String(length=300), nullable=True),
        sa.Column(
            'eligibility_notes',
            postgresql.ARRAY(sa.String(length=300)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column('added_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.Column(
            'updated_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.CheckConstraint(
            "normalized_email <> ''",
            name=op.f('ck_campaign_recipients_normalized_email_not_empty'),
        ),
        sa.ForeignKeyConstraint(
            ['added_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_campaign_recipients_added_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['campaign_id'],
            ['outreach_campaigns.id'],
            name=op.f('fk_campaign_recipients_campaign_id_outreach_campaigns'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['contact_id'],
            ['contacts.id'],
            name=op.f('fk_campaign_recipients_contact_id_contacts'),
            ondelete='RESTRICT',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_campaign_recipients_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_lead_id'],
            ['workspace_leads.id'],
            name=op.f('fk_campaign_recipients_workspace_lead_id_workspace_leads'),
            ondelete='SET NULL',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_campaign_recipients')),
        sa.UniqueConstraint(
            'campaign_id',
            'normalized_email',
            name='uq_campaign_recipients_campaign_email',
        ),
        sa.UniqueConstraint(
            'campaign_id',
            'contact_id',
            name='uq_campaign_recipients_campaign_contact',
        ),
    )
    op.create_index(
        'ix_campaign_recipients_campaign_status',
        'campaign_recipients',
        ['campaign_id', 'status'],
        unique=False,
    )
    op.create_index(
        'ix_campaign_recipients_workspace_status',
        'campaign_recipients',
        ['workspace_id', 'status'],
        unique=False,
    )
    op.create_index(
        'ix_campaign_recipients_contact_id',
        'campaign_recipients',
        ['contact_id'],
        unique=False,
    )

    op.create_table(
        'campaign_message_drafts',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_id', sa.Uuid(), nullable=False),
        sa.Column('recipient_id', sa.Uuid(), nullable=False),
        sa.Column('subject', sa.String(length=500), nullable=False),
        sa.Column('body', sa.Text(), nullable=False),
        sa.Column(
            'body_format',
            sa.Enum(
                'plain_text',
                'html',
                name='campaign_message_format',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='plain_text',
            nullable=False,
        ),
        sa.Column(
            'status',
            sa.Enum(
                'draft',
                'ready',
                name='campaign_message_status',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='draft',
            nullable=False,
        ),
        sa.Column('created_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column('updated_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.Column(
            'updated_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ['campaign_id'],
            ['outreach_campaigns.id'],
            name=op.f('fk_campaign_message_drafts_campaign_id_outreach_campaigns'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['created_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_campaign_message_drafts_created_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['recipient_id'],
            ['campaign_recipients.id'],
            name=op.f('fk_campaign_message_drafts_recipient_id_campaign_recipients'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['updated_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_campaign_message_drafts_updated_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_campaign_message_drafts_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_campaign_message_drafts')),
        sa.UniqueConstraint(
            'recipient_id',
            name='uq_campaign_message_drafts_recipient_id',
        ),
    )
    op.create_index(
        'ix_campaign_message_drafts_campaign_id',
        'campaign_message_drafts',
        ['campaign_id'],
        unique=False,
    )

    op.create_table(
        'campaign_approvals',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_revision', sa.Integer(), nullable=False),
        sa.Column('approver_membership_id', sa.Uuid(), nullable=True),
        sa.Column(
            'status',
            sa.Enum(
                'approved',
                'rejected',
                'invalidated',
                name='campaign_approval_status',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            nullable=False,
        ),
        sa.Column('comment', sa.Text(), nullable=True),
        sa.Column('decided_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('invalidated_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.CheckConstraint(
            'campaign_revision >= 1',
            name=op.f('ck_campaign_approvals_campaign_revision_positive'),
        ),
        sa.ForeignKeyConstraint(
            ['approver_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_campaign_approvals_approver_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['campaign_id'],
            ['outreach_campaigns.id'],
            name=op.f('fk_campaign_approvals_campaign_id_outreach_campaigns'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_campaign_approvals_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_campaign_approvals')),
    )
    op.create_index(
        'ix_campaign_approvals_campaign_created',
        'campaign_approvals',
        ['campaign_id', 'created_at'],
        unique=False,
    )
    op.create_index(
        'ix_campaign_approvals_campaign_revision',
        'campaign_approvals',
        ['campaign_id', 'campaign_revision'],
        unique=False,
    )

    op.create_table(
        'contact_suppressions',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('contact_id', sa.Uuid(), nullable=True),
        sa.Column('email', sa.String(length=320), nullable=False),
        sa.Column('normalized_email', sa.String(length=320), nullable=False),
        sa.Column('reason', sa.String(length=300), nullable=False),
        sa.Column('source', sa.String(length=100), server_default='manual', nullable=False),
        sa.Column('created_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.CheckConstraint(
            "normalized_email <> ''",
            name=op.f('ck_contact_suppressions_normalized_email_not_empty'),
        ),
        sa.ForeignKeyConstraint(
            ['contact_id'],
            ['contacts.id'],
            name=op.f('fk_contact_suppressions_contact_id_contacts'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['created_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_contact_suppressions_created_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_contact_suppressions_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_contact_suppressions')),
        sa.UniqueConstraint(
            'workspace_id',
            'normalized_email',
            name='uq_contact_suppressions_workspace_email',
        ),
    )
    op.create_index(
        'ix_contact_suppressions_workspace_created',
        'contact_suppressions',
        ['workspace_id', 'created_at'],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        'ix_contact_suppressions_workspace_created',
        table_name='contact_suppressions',
    )
    op.drop_table('contact_suppressions')
    op.drop_index(
        'ix_campaign_approvals_campaign_revision',
        table_name='campaign_approvals',
    )
    op.drop_index(
        'ix_campaign_approvals_campaign_created',
        table_name='campaign_approvals',
    )
    op.drop_table('campaign_approvals')
    op.drop_index(
        'ix_campaign_message_drafts_campaign_id',
        table_name='campaign_message_drafts',
    )
    op.drop_table('campaign_message_drafts')
    op.drop_index(
        'ix_campaign_recipients_contact_id',
        table_name='campaign_recipients',
    )
    op.drop_index(
        'ix_campaign_recipients_workspace_status',
        table_name='campaign_recipients',
    )
    op.drop_index(
        'ix_campaign_recipients_campaign_status',
        table_name='campaign_recipients',
    )
    op.drop_table('campaign_recipients')
    op.drop_index(
        'ix_outreach_campaigns_workspace_created',
        table_name='outreach_campaigns',
    )
    op.drop_index(
        'ix_outreach_campaigns_workspace_status',
        table_name='outreach_campaigns',
    )
    op.drop_table('outreach_campaigns')
