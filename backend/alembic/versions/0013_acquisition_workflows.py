"""acquisition workflow foundation

Revision ID: 0013_acquisition_workflows
Revises: 0012_follow_up_sequences
Create Date: 2026-12-18 22:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = '0013_acquisition_workflows'
down_revision: Union[str, Sequence[str], None] = '0012_follow_up_sequences'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'workspace_workflows',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('template_key', sa.String(length=100), nullable=True),
        sa.Column(
            'template_version',
            sa.Integer(),
            server_default=sa.text('1'),
            nullable=False,
        ),
        sa.Column(
            'source',
            sa.Enum(
                'template',
                'custom',
                'ai',
                name='workflow_source',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='custom',
            nullable=False,
        ),
        sa.Column(
            'status',
            sa.Enum(
                'draft',
                'pending_approval',
                'approved',
                'active',
                'paused',
                'archived',
                name='workflow_status',
                native_enum=False,
                create_constraint=True,
                length=30,
            ),
            server_default='draft',
            nullable=False,
        ),
        sa.Column(
            'revision',
            sa.Integer(),
            server_default=sa.text('1'),
            nullable=False,
        ),
        sa.Column(
            'trigger_type',
            sa.Enum(
                'manual',
                'campaign_approved',
                'prospect_qualified',
                name='workflow_trigger_type',
                native_enum=False,
                create_constraint=True,
                length=30,
            ),
            server_default='manual',
            nullable=False,
        ),
        sa.Column(
            'trigger_config',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            'config',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column('approved_revision', sa.Integer(), nullable=True),
        sa.Column('approved_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column('approved_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('activated_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('activated_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column('paused_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('paused_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column('archived_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('archived_by_membership_id', sa.Uuid(), nullable=True),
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
        sa.CheckConstraint(
            "name <> ''",
            name=op.f('ck_workspace_workflows_name_not_empty'),
        ),
        sa.CheckConstraint(
            'revision >= 1',
            name=op.f('ck_workspace_workflows_revision_positive'),
        ),
        sa.CheckConstraint(
            'template_version >= 1',
            name=op.f('ck_workspace_workflows_template_version_positive'),
        ),
        sa.ForeignKeyConstraint(
            ['activated_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_workspace_workflows_activated_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['approved_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_workspace_workflows_approved_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['archived_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_workspace_workflows_archived_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['created_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_workspace_workflows_created_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['paused_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_workspace_workflows_paused_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['updated_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_workspace_workflows_updated_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_workspace_workflows_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_workspace_workflows')),
    )
    op.create_index(
        'ix_workspace_workflows_workspace_status',
        'workspace_workflows',
        ['workspace_id', 'status'],
        unique=False,
    )
    op.create_index(
        'ix_workspace_workflows_workspace_trigger',
        'workspace_workflows',
        ['workspace_id', 'trigger_type', 'status'],
        unique=False,
    )
    op.create_index(
        'ix_workspace_workflows_workspace_created',
        'workspace_workflows',
        ['workspace_id', 'created_at'],
        unique=False,
    )

    op.create_table(
        'workflow_revisions',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('workflow_id', sa.Uuid(), nullable=False),
        sa.Column('revision', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('template_key', sa.String(length=100), nullable=True),
        sa.Column(
            'template_version',
            sa.Integer(),
            server_default=sa.text('1'),
            nullable=False,
        ),
        sa.Column(
            'source',
            sa.Enum(
                'template',
                'custom',
                'ai',
                name='workflow_source',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='custom',
            nullable=False,
        ),
        sa.Column(
            'trigger_type',
            sa.Enum(
                'manual',
                'campaign_approved',
                'prospect_qualified',
                name='workflow_trigger_type',
                native_enum=False,
                create_constraint=True,
                length=30,
            ),
            server_default='manual',
            nullable=False,
        ),
        sa.Column(
            'trigger_config',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            'config',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            'steps_snapshot',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column('actor_membership_id', sa.Uuid(), nullable=True),
        sa.Column('change_reason', sa.String(length=200), nullable=True),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.CheckConstraint(
            'revision >= 1',
            name=op.f('ck_workflow_revisions_revision_positive'),
        ),
        sa.ForeignKeyConstraint(
            ['actor_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_workflow_revisions_actor_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workflow_id'],
            ['workspace_workflows.id'],
            name=op.f('fk_workflow_revisions_workflow_id_workspace_workflows'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_workflow_revisions_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_workflow_revisions')),
        sa.UniqueConstraint(
            'workflow_id',
            'revision',
            name='uq_workflow_revisions_workflow_revision',
        ),
    )
    op.create_index(
        'ix_workflow_revisions_workspace_workflow',
        'workflow_revisions',
        ['workspace_id', 'workflow_id'],
        unique=False,
    )

    op.create_table(
        'workflow_steps',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('workflow_id', sa.Uuid(), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False),
        sa.Column('action_type', sa.String(length=60), nullable=False),
        sa.Column('label', sa.String(length=200), nullable=True),
        sa.Column(
            'config',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            'conditions',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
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
            'position >= 1',
            name=op.f('ck_workflow_steps_position_positive'),
        ),
        sa.ForeignKeyConstraint(
            ['workflow_id'],
            ['workspace_workflows.id'],
            name=op.f('fk_workflow_steps_workflow_id_workspace_workflows'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_workflow_steps_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_workflow_steps')),
        sa.UniqueConstraint(
            'workflow_id',
            'position',
            name='uq_workflow_steps_workflow_position',
        ),
    )
    op.create_index(
        'ix_workflow_steps_workspace_workflow',
        'workflow_steps',
        ['workspace_id', 'workflow_id'],
        unique=False,
    )

    op.create_table(
        'workflow_executions',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('workflow_id', sa.Uuid(), nullable=False),
        sa.Column('workflow_revision', sa.Integer(), nullable=False),
        sa.Column(
            'trigger_type',
            sa.Enum(
                'manual',
                'campaign_approved',
                'prospect_qualified',
                name='workflow_trigger_type',
                native_enum=False,
                create_constraint=True,
                length=30,
            ),
            nullable=False,
        ),
        sa.Column(
            'trigger_payload',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            'snapshot',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            'context',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            'status',
            sa.Enum(
                'pending',
                'running',
                'paused',
                'needs_review',
                'completed',
                'failed',
                'blocked',
                'cancelled',
                name='workflow_execution_status',
                native_enum=False,
                create_constraint=True,
                length=30,
            ),
            server_default='pending',
            nullable=False,
        ),
        sa.Column('current_step_position', sa.Integer(), nullable=True),
        sa.Column('idempotency_key', sa.String(length=300), nullable=False),
        sa.Column('requested_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column(
            'requested_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.Column('started_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('paused_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('paused_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column('resumed_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column('cancelled_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('cancelled_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column('next_retry_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('failure_reason', sa.Text(), nullable=True),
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
            'workflow_revision >= 1',
            name=op.f('ck_workflow_executions_revision_positive'),
        ),
        sa.ForeignKeyConstraint(
            ['cancelled_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_workflow_executions_cancelled_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['paused_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_workflow_executions_paused_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['requested_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_workflow_executions_requested_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['resumed_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_workflow_executions_resumed_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workflow_id'],
            ['workspace_workflows.id'],
            name=op.f('fk_workflow_executions_workflow_id_workspace_workflows'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_workflow_executions_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_workflow_executions')),
        sa.UniqueConstraint(
            'workflow_id',
            'idempotency_key',
            name='uq_workflow_executions_workflow_idempotency',
        ),
    )
    op.create_index(
        'ix_workflow_executions_workspace_status',
        'workflow_executions',
        ['workspace_id', 'status'],
        unique=False,
    )
    op.create_index(
        'ix_workflow_executions_due',
        'workflow_executions',
        ['status', 'next_retry_at'],
        unique=False,
    )
    op.create_index(
        'ix_workflow_executions_workflow_created',
        'workflow_executions',
        ['workflow_id', 'created_at'],
        unique=False,
    )

    op.create_table(
        'workflow_step_executions',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('workflow_execution_id', sa.Uuid(), nullable=False),
        sa.Column('workflow_step_id', sa.Uuid(), nullable=True),
        sa.Column('position', sa.Integer(), nullable=False),
        sa.Column('action_type', sa.String(length=60), nullable=False),
        sa.Column('label', sa.String(length=200), nullable=True),
        sa.Column(
            'config',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            'conditions',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            'status',
            sa.Enum(
                'pending',
                'running',
                'retry_scheduled',
                'completed',
                'skipped',
                'blocked',
                'failed',
                'needs_review',
                'cancelled',
                name='workflow_step_status',
                native_enum=False,
                create_constraint=True,
                length=30,
            ),
            server_default='pending',
            nullable=False,
        ),
        sa.Column(
            'attempt_count',
            sa.Integer(),
            server_default=sa.text('0'),
            nullable=False,
        ),
        sa.Column('idempotency_key', sa.String(length=300), nullable=False),
        sa.Column('started_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('next_retry_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            'result',
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column('reason', sa.Text(), nullable=True),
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
            'position >= 1',
            name=op.f('ck_workflow_step_executions_position_positive'),
        ),
        sa.CheckConstraint(
            'attempt_count >= 0',
            name=op.f('ck_workflow_step_executions_attempt_count_nonnegative'),
        ),
        sa.ForeignKeyConstraint(
            ['workflow_execution_id'],
            ['workflow_executions.id'],
            name=op.f(
                'fk_workflow_step_executions_workflow_execution_id_workflow_executions'
            ),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['workflow_step_id'],
            ['workflow_steps.id'],
            name=op.f(
                'fk_workflow_step_executions_workflow_step_id_workflow_steps'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_workflow_step_executions_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint(
            'id',
            name=op.f('pk_workflow_step_executions'),
        ),
        sa.UniqueConstraint(
            'workflow_execution_id',
            'position',
            name='uq_workflow_step_executions_execution_position',
        ),
    )
    op.create_index(
        'ix_workflow_step_executions_workspace_status',
        'workflow_step_executions',
        ['workspace_id', 'status'],
        unique=False,
    )
    op.create_index(
        'ix_workflow_step_executions_due',
        'workflow_step_executions',
        ['status', 'next_retry_at'],
        unique=False,
    )
    op.create_index(
        'ix_workflow_step_executions_execution',
        'workflow_step_executions',
        ['workflow_execution_id'],
        unique=False,
    )

    op.create_table(
        'workflow_plan_proposals',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('objective', sa.Text(), nullable=False),
        sa.Column(
            'status',
            sa.Enum(
                'proposed',
                'approved',
                'rejected',
                name='workflow_plan_status',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='proposed',
            nullable=False,
        ),
        sa.Column('provider', sa.String(length=50), nullable=True),
        sa.Column('model', sa.String(length=100), nullable=True),
        sa.Column(
            'plan_data',
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column('created_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column('reviewed_by_membership_id', sa.Uuid(), nullable=True),
        sa.Column('reviewed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('workflow_id', sa.Uuid(), nullable=True),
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
            "objective <> ''",
            name=op.f('ck_workflow_plan_proposals_objective_not_empty'),
        ),
        sa.ForeignKeyConstraint(
            ['created_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_workflow_plan_proposals_created_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['reviewed_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_workflow_plan_proposals_reviewed_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workflow_id'],
            ['workspace_workflows.id'],
            name=op.f(
                'fk_workflow_plan_proposals_workflow_id_workspace_workflows'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_workflow_plan_proposals_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint(
            'id',
            name=op.f('pk_workflow_plan_proposals'),
        ),
    )
    op.create_index(
        'ix_workflow_plan_proposals_workspace_status',
        'workflow_plan_proposals',
        ['workspace_id', 'status'],
        unique=False,
    )
    op.create_index(
        'ix_workflow_plan_proposals_workspace_created',
        'workflow_plan_proposals',
        ['workspace_id', 'created_at'],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        'ix_workflow_plan_proposals_workspace_created',
        table_name='workflow_plan_proposals',
    )
    op.drop_index(
        'ix_workflow_plan_proposals_workspace_status',
        table_name='workflow_plan_proposals',
    )
    op.drop_table('workflow_plan_proposals')
    op.drop_index(
        'ix_workflow_step_executions_execution',
        table_name='workflow_step_executions',
    )
    op.drop_index(
        'ix_workflow_step_executions_due',
        table_name='workflow_step_executions',
    )
    op.drop_index(
        'ix_workflow_step_executions_workspace_status',
        table_name='workflow_step_executions',
    )
    op.drop_table('workflow_step_executions')
    op.drop_index(
        'ix_workflow_executions_workflow_created',
        table_name='workflow_executions',
    )
    op.drop_index(
        'ix_workflow_executions_due',
        table_name='workflow_executions',
    )
    op.drop_index(
        'ix_workflow_executions_workspace_status',
        table_name='workflow_executions',
    )
    op.drop_table('workflow_executions')
    op.drop_index(
        'ix_workflow_steps_workspace_workflow',
        table_name='workflow_steps',
    )
    op.drop_table('workflow_steps')
    op.drop_index(
        'ix_workflow_revisions_workspace_workflow',
        table_name='workflow_revisions',
    )
    op.drop_table('workflow_revisions')
    op.drop_index(
        'ix_workspace_workflows_workspace_created',
        table_name='workspace_workflows',
    )
    op.drop_index(
        'ix_workspace_workflows_workspace_trigger',
        table_name='workspace_workflows',
    )
    op.drop_index(
        'ix_workspace_workflows_workspace_status',
        table_name='workspace_workflows',
    )
    op.drop_table('workspace_workflows')
