"""automated follow-up sequences and reply-aware execution

Revision ID: 0012_follow_up_sequences
Revises: 0011_conversation_management
Create Date: 2026-12-18 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0012_follow_up_sequences'
down_revision: Union[str, Sequence[str], None] = '0011_conversation_management'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'campaign_follow_up_steps',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_id', sa.Uuid(), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False),
        sa.Column('delay_seconds', sa.Integer(), nullable=False),
        sa.Column('subject_template', sa.String(length=500), nullable=False),
        sa.Column('body_template', sa.Text(), nullable=False),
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
            'position >= 1',
            name=op.f('ck_campaign_follow_up_steps_position_positive'),
        ),
        sa.CheckConstraint(
            'delay_seconds >= 1',
            name=op.f('ck_campaign_follow_up_steps_delay_positive'),
        ),
        sa.ForeignKeyConstraint(
            ['campaign_id'],
            ['outreach_campaigns.id'],
            name=op.f('fk_campaign_follow_up_steps_campaign_id_outreach_campaigns'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['created_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_campaign_follow_up_steps_created_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['updated_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_campaign_follow_up_steps_updated_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_campaign_follow_up_steps_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_campaign_follow_up_steps')),
        sa.UniqueConstraint(
            'campaign_id',
            'position',
            name='uq_campaign_follow_up_steps_campaign_position',
        ),
    )
    op.create_index(
        'ix_campaign_follow_up_steps_workspace_campaign',
        'campaign_follow_up_steps',
        ['workspace_id', 'campaign_id'],
        unique=False,
    )

    op.create_table(
        'campaign_follow_up_progressions',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_execution_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_recipient_id', sa.Uuid(), nullable=False),
        sa.Column(
            'status',
            sa.Enum(
                'pending',
                'active',
                'completed',
                'stopped',
                'blocked',
                'failed',
                'uncertain',
                'cancelled',
                name='follow_up_progression_status',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='pending',
            nullable=False,
        ),
        sa.Column('next_step_position', sa.Integer(), nullable=True),
        sa.Column('reason', sa.String(length=300), nullable=True),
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
        sa.ForeignKeyConstraint(
            ['campaign_execution_id'],
            ['campaign_executions.id'],
            name=op.f(
                'fk_campaign_follow_up_progressions_campaign_execution_id_campaign_executions'
            ),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['campaign_id'],
            ['outreach_campaigns.id'],
            name=op.f(
                'fk_campaign_follow_up_progressions_campaign_id_outreach_campaigns'
            ),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['campaign_recipient_id'],
            ['campaign_recipients.id'],
            name=op.f(
                'fk_campaign_follow_up_progressions_campaign_recipient_id_campaign_recipients'
            ),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f(
                'fk_campaign_follow_up_progressions_workspace_id_workspaces'
            ),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint(
            'id',
            name=op.f('pk_campaign_follow_up_progressions'),
        ),
        sa.UniqueConstraint(
            'campaign_execution_id',
            'campaign_recipient_id',
            name='uq_campaign_follow_up_progressions_execution_recipient',
        ),
    )
    op.create_index(
        'ix_campaign_follow_up_progressions_workspace_campaign',
        'campaign_follow_up_progressions',
        ['workspace_id', 'campaign_id'],
        unique=False,
    )
    op.create_index(
        'ix_campaign_follow_up_progressions_workspace_status',
        'campaign_follow_up_progressions',
        ['workspace_id', 'status'],
        unique=False,
    )
    op.create_index(
        'ix_campaign_follow_up_progressions_recipient',
        'campaign_follow_up_progressions',
        ['campaign_recipient_id'],
        unique=False,
    )

    op.create_table(
        'campaign_follow_up_runs',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_execution_id', sa.Uuid(), nullable=False),
        sa.Column('campaign_recipient_id', sa.Uuid(), nullable=False),
        sa.Column('progression_id', sa.Uuid(), nullable=False),
        sa.Column('sequence_step_id', sa.Uuid(), nullable=False),
        sa.Column('step_position', sa.Integer(), nullable=False),
        sa.Column(
            'status',
            sa.Enum(
                'scheduled',
                'sending',
                'accepted',
                'skipped',
                'blocked',
                'failed',
                'uncertain',
                'cancelled',
                name='follow_up_run_status',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='scheduled',
            nullable=False,
        ),
        sa.Column('scheduled_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('due_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('reason', sa.String(length=300), nullable=True),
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
            'step_position >= 1',
            name=op.f('ck_campaign_follow_up_runs_step_position_positive'),
        ),
        sa.ForeignKeyConstraint(
            ['campaign_execution_id'],
            ['campaign_executions.id'],
            name=op.f(
                'fk_campaign_follow_up_runs_campaign_execution_id_campaign_executions'
            ),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['campaign_id'],
            ['outreach_campaigns.id'],
            name=op.f(
                'fk_campaign_follow_up_runs_campaign_id_outreach_campaigns'
            ),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['campaign_recipient_id'],
            ['campaign_recipients.id'],
            name=op.f(
                'fk_campaign_follow_up_runs_campaign_recipient_id_campaign_recipients'
            ),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['progression_id'],
            ['campaign_follow_up_progressions.id'],
            name=op.f(
                'fk_campaign_follow_up_runs_progression_id_campaign_follow_up_progressions'
            ),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['sequence_step_id'],
            ['campaign_follow_up_steps.id'],
            name=op.f(
                'fk_campaign_follow_up_runs_sequence_step_id_campaign_follow_up_steps'
            ),
            ondelete='RESTRICT',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_campaign_follow_up_runs_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_campaign_follow_up_runs')),
        sa.UniqueConstraint(
            'progression_id',
            'step_position',
            name='uq_campaign_follow_up_runs_progression_position',
        ),
        sa.UniqueConstraint(
            'campaign_execution_id',
            'campaign_recipient_id',
            'step_position',
            name='uq_campaign_follow_up_runs_execution_recipient_position',
        ),
    )
    op.create_index(
        'ix_campaign_follow_up_runs_workspace_campaign',
        'campaign_follow_up_runs',
        ['workspace_id', 'campaign_id'],
        unique=False,
    )
    op.create_index(
        'ix_campaign_follow_up_runs_status_due',
        'campaign_follow_up_runs',
        ['status', 'due_at'],
        unique=False,
    )
    op.create_index(
        'ix_campaign_follow_up_runs_execution_status',
        'campaign_follow_up_runs',
        ['campaign_execution_id', 'status'],
        unique=False,
    )

    op.add_column(
        'delivery_attempts',
        sa.Column('follow_up_run_id', sa.Uuid(), nullable=True),
    )
    op.create_foreign_key(
        op.f('fk_delivery_attempts_follow_up_run_id_campaign_follow_up_runs'),
        'delivery_attempts',
        'campaign_follow_up_runs',
        ['follow_up_run_id'],
        ['id'],
        ondelete='SET NULL',
    )
    op.create_unique_constraint(
        'uq_delivery_attempts_follow_up_run_id',
        'delivery_attempts',
        ['follow_up_run_id'],
    )
    op.drop_constraint(
        'uq_delivery_attempts_execution_recipient',
        'delivery_attempts',
        type_='unique',
    )


def downgrade() -> None:
    op.create_unique_constraint(
        'uq_delivery_attempts_execution_recipient',
        'delivery_attempts',
        ['campaign_execution_id', 'campaign_recipient_id'],
    )
    op.drop_constraint(
        'uq_delivery_attempts_follow_up_run_id',
        'delivery_attempts',
        type_='unique',
    )
    op.drop_constraint(
        op.f('fk_delivery_attempts_follow_up_run_id_campaign_follow_up_runs'),
        'delivery_attempts',
        type_='foreignkey',
    )
    op.drop_column('delivery_attempts', 'follow_up_run_id')
    op.drop_index(
        'ix_campaign_follow_up_runs_execution_status',
        table_name='campaign_follow_up_runs',
    )
    op.drop_index(
        'ix_campaign_follow_up_runs_status_due',
        table_name='campaign_follow_up_runs',
    )
    op.drop_index(
        'ix_campaign_follow_up_runs_workspace_campaign',
        table_name='campaign_follow_up_runs',
    )
    op.drop_table('campaign_follow_up_runs')
    op.drop_index(
        'ix_campaign_follow_up_progressions_recipient',
        table_name='campaign_follow_up_progressions',
    )
    op.drop_index(
        'ix_campaign_follow_up_progressions_workspace_status',
        table_name='campaign_follow_up_progressions',
    )
    op.drop_index(
        'ix_campaign_follow_up_progressions_workspace_campaign',
        table_name='campaign_follow_up_progressions',
    )
    op.drop_table('campaign_follow_up_progressions')
    op.drop_index(
        'ix_campaign_follow_up_steps_workspace_campaign',
        table_name='campaign_follow_up_steps',
    )
    op.drop_table('campaign_follow_up_steps')
