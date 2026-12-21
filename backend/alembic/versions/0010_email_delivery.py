"""email delivery engine

Revision ID: 0010_email_delivery
Revises: 0009_mailbox_accounts
Create Date: 2026-12-06 15:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0010_email_delivery'
down_revision: Union[str, Sequence[str], None] = '0009_mailbox_accounts'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'outreach_campaigns',
        sa.Column('sender_account_id', sa.Uuid(), nullable=True),
    )
    op.create_foreign_key(
        op.f('fk_outreach_campaigns_sender_account_id_sender_accounts'),
        'outreach_campaigns',
        'sender_accounts',
        ['sender_account_id'],
        ['id'],
        ondelete='SET NULL',
    )
    op.add_column(
        'campaign_approvals',
        sa.Column('sender_account_id', sa.Uuid(), nullable=True),
    )
    op.create_foreign_key(
        op.f('fk_campaign_approvals_sender_account_id_sender_accounts'),
        'campaign_approvals',
        'sender_accounts',
        ['sender_account_id'],
        ['id'],
        ondelete='SET NULL',
    )

    op.create_table(
        'campaign_executions',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_revision', sa.Integer(), nullable=False),
        sa.Column('sender_account_id', sa.Uuid(), nullable=True),
        sa.Column(
            'status',
            sa.Enum(
                'active',
                'paused',
                'completed',
                'cancelled',
                'failed',
                name='campaign_execution_status',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='active',
            nullable=False,
        ),
        sa.Column('requested_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('started_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('paused_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('cancelled_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('actor_membership_id', sa.Uuid(), nullable=True),
        sa.Column('recipient_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
        sa.Column('pending_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
        sa.Column('accepted_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
        sa.Column('failed_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
        sa.Column('blocked_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
        sa.Column('uncertain_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
        sa.Column(
            'failure_category',
            sa.Enum(
                'authentication',
                'configuration',
                'tls',
                'connection',
                'rate_limited',
                'recipient_rejected',
                'sender_rejected',
                'message_rejected',
                'suppressed',
                'ineligible',
                'quiet_hours',
                'limit_reached',
                'emergency_stop',
                'approval_invalid',
                'sender_invalid',
                'ambiguous',
                'unknown',
                name='delivery_failure_category',
                native_enum=False,
                create_constraint=True,
                length=40,
            ),
            nullable=True,
        ),
        sa.Column('failure_message', sa.String(length=300), nullable=True),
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
            'campaign_revision >= 1',
            name=op.f('ck_campaign_executions_revision_positive'),
        ),
        sa.ForeignKeyConstraint(
            ['actor_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_campaign_executions_actor_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['campaign_id'],
            ['outreach_campaigns.id'],
            name=op.f('fk_campaign_executions_campaign_id_outreach_campaigns'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['sender_account_id'],
            ['sender_accounts.id'],
            name=op.f('fk_campaign_executions_sender_account_id_sender_accounts'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_campaign_executions_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_campaign_executions')),
        sa.UniqueConstraint(
            'campaign_id',
            name='uq_campaign_executions_campaign_id',
        ),
    )
    op.create_index(
        'ix_campaign_executions_workspace_status',
        'campaign_executions',
        ['workspace_id', 'status'],
        unique=False,
    )

    op.create_table(
        'delivery_attempts',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_execution_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_recipient_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_revision', sa.Integer(), nullable=False),
        sa.Column('sender_account_id', sa.Uuid(), nullable=True),
        sa.Column('idempotency_key', sa.String(length=200), nullable=False),
        sa.Column(
            'status',
            sa.Enum(
                'pending',
                'sending',
                'accepted',
                'retry_scheduled',
                'failed',
                'blocked',
                'uncertain',
                'cancelled',
                name='delivery_attempt_status',
                native_enum=False,
                create_constraint=True,
                length=30,
            ),
            server_default='pending',
            nullable=False,
        ),
        sa.Column('attempt_number', sa.Integer(), server_default=sa.text('0'), nullable=False),
        sa.Column('started_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('next_retry_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('response_category', sa.String(length=50), nullable=True),
        sa.Column('smtp_message_id', sa.String(length=500), nullable=True),
        sa.Column('message_id_header', sa.String(length=500), nullable=True),
        sa.Column(
            'failure_category',
            sa.Enum(
                'authentication',
                'configuration',
                'tls',
                'connection',
                'rate_limited',
                'recipient_rejected',
                'sender_rejected',
                'message_rejected',
                'suppressed',
                'ineligible',
                'quiet_hours',
                'limit_reached',
                'emergency_stop',
                'approval_invalid',
                'sender_invalid',
                'ambiguous',
                'unknown',
                name='delivery_failure_category',
                native_enum=False,
                create_constraint=True,
                length=40,
            ),
            nullable=True,
        ),
        sa.Column('failure_message', sa.String(length=300), nullable=True),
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
            'attempt_number >= 0',
            name=op.f('ck_delivery_attempts_attempt_number_nonnegative'),
        ),
        sa.ForeignKeyConstraint(
            ['campaign_execution_id'],
            ['campaign_executions.id'],
            name=op.f('fk_delivery_attempts_campaign_execution_id_campaign_executions'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['campaign_id'],
            ['outreach_campaigns.id'],
            name=op.f('fk_delivery_attempts_campaign_id_outreach_campaigns'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['campaign_recipient_id'],
            ['campaign_recipients.id'],
            name=op.f('fk_delivery_attempts_campaign_recipient_id_campaign_recipients'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['sender_account_id'],
            ['sender_accounts.id'],
            name=op.f('fk_delivery_attempts_sender_account_id_sender_accounts'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_delivery_attempts_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_delivery_attempts')),
        sa.UniqueConstraint(
            'idempotency_key',
            name='uq_delivery_attempts_idempotency_key',
        ),
        sa.UniqueConstraint(
            'campaign_execution_id',
            'campaign_recipient_id',
            name='uq_delivery_attempts_execution_recipient',
        ),
    )
    op.create_index(
        'ix_delivery_attempts_due',
        'delivery_attempts',
        ['status', 'next_retry_at'],
        unique=False,
    )
    op.create_index(
        'ix_delivery_attempts_workspace_status',
        'delivery_attempts',
        ['workspace_id', 'status'],
        unique=False,
    )
    op.create_index(
        'ix_delivery_attempts_execution_status',
        'delivery_attempts',
        ['campaign_execution_id', 'status'],
        unique=False,
    )

    op.create_table(
        'workspace_delivery_settings',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('emergency_stop', sa.Boolean(), server_default=sa.text('false'), nullable=False),
        sa.Column('max_per_sender_per_hour', sa.Integer(), server_default=sa.text('50'), nullable=False),
        sa.Column('max_per_campaign_per_hour', sa.Integer(), server_default=sa.text('100'), nullable=False),
        sa.Column('quiet_hours_start', sa.Integer(), nullable=True),
        sa.Column('quiet_hours_end', sa.Integer(), nullable=True),
        sa.Column('quiet_hours_timezone', sa.String(length=64), server_default='UTC', nullable=False),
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
            'max_per_sender_per_hour > 0',
            name=op.f('ck_workspace_delivery_settings_sender_limit_positive'),
        ),
        sa.CheckConstraint(
            'max_per_campaign_per_hour > 0',
            name=op.f('ck_workspace_delivery_settings_campaign_limit_positive'),
        ),
        sa.CheckConstraint(
            'quiet_hours_start IS NULL OR (quiet_hours_start >= 0 AND quiet_hours_start <= 23)',
            name=op.f('ck_workspace_delivery_settings_quiet_hours_start_range'),
        ),
        sa.CheckConstraint(
            'quiet_hours_end IS NULL OR (quiet_hours_end >= 0 AND quiet_hours_end <= 23)',
            name=op.f('ck_workspace_delivery_settings_quiet_hours_end_range'),
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_workspace_delivery_settings_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_workspace_delivery_settings')),
        sa.UniqueConstraint(
            'workspace_id',
            name='uq_workspace_delivery_settings_workspace_id',
        ),
    )


def downgrade() -> None:
    op.drop_table('workspace_delivery_settings')
    op.drop_index('ix_delivery_attempts_execution_status', table_name='delivery_attempts')
    op.drop_index('ix_delivery_attempts_workspace_status', table_name='delivery_attempts')
    op.drop_index('ix_delivery_attempts_due', table_name='delivery_attempts')
    op.drop_table('delivery_attempts')
    op.drop_index('ix_campaign_executions_workspace_status', table_name='campaign_executions')
    op.drop_table('campaign_executions')
    op.drop_constraint(
        op.f('fk_campaign_approvals_sender_account_id_sender_accounts'),
        'campaign_approvals',
        type_='foreignkey',
    )
    op.drop_column('campaign_approvals', 'sender_account_id')
    op.drop_constraint(
        op.f('fk_outreach_campaigns_sender_account_id_sender_accounts'),
        'outreach_campaigns',
        type_='foreignkey',
    )
    op.drop_column('outreach_campaigns', 'sender_account_id')
