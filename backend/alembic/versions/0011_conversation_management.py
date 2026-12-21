"""conversation management and reply association

Revision ID: 0011_conversation_management
Revises: 0010_email_delivery
Create Date: 2026-12-16 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0011_conversation_management'
down_revision: Union[str, Sequence[str], None] = '0010_email_delivery'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'conversations',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('contact_id', sa.Uuid(), nullable=True),
        sa.Column('organisation_id', sa.Uuid(), nullable=True),
        sa.Column('campaign_id', sa.Uuid(), nullable=True),
        sa.Column('campaign_recipient_id', sa.Uuid(), nullable=True),
        sa.Column('mailbox_account_id', sa.Uuid(), nullable=True),
        sa.Column('subject', sa.String(length=1000), server_default='', nullable=False),
        sa.Column(
            'participants',
            sa.ARRAY(sa.String(length=320)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column(
            'status',
            sa.Enum(
                'open',
                'awaiting_reply',
                'replied',
                'needs_review',
                'closed',
                name='conversation_status',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='open',
            nullable=False,
        ),
        sa.Column(
            'association_status',
            sa.Enum(
                'linked',
                'unmatched',
                'ambiguous',
                'reviewed',
                name='conversation_association_status',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='unmatched',
            nullable=False,
        ),
        sa.Column('needs_review', sa.Boolean(), server_default=sa.text('false'), nullable=False),
        sa.Column('association_notes', sa.Text(), nullable=True),
        sa.Column('last_message_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_inbound_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_outbound_at', sa.DateTime(timezone=True), nullable=True),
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
            name=op.f('fk_conversations_campaign_id_outreach_campaigns'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['campaign_recipient_id'],
            ['campaign_recipients.id'],
            name=op.f('fk_conversations_campaign_recipient_id_campaign_recipients'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['contact_id'],
            ['contacts.id'],
            name=op.f('fk_conversations_contact_id_contacts'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['mailbox_account_id'],
            ['mailbox_accounts.id'],
            name=op.f('fk_conversations_mailbox_account_id_mailbox_accounts'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['organisation_id'],
            ['organisations.id'],
            name=op.f('fk_conversations_organisation_id_organisations'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_conversations_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_conversations')),
    )
    op.create_index(
        'ix_conversations_workspace_status_last_message',
        'conversations',
        ['workspace_id', 'status', 'last_message_at'],
        unique=False,
    )
    op.create_index(
        'ix_conversations_workspace_contact',
        'conversations',
        ['workspace_id', 'contact_id'],
        unique=False,
    )
    op.create_index(
        'ix_conversations_workspace_campaign',
        'conversations',
        ['workspace_id', 'campaign_id'],
        unique=False,
    )
    op.create_index(
        'ix_conversations_workspace_review',
        'conversations',
        ['workspace_id', 'needs_review'],
        unique=False,
    )

    op.create_table(
        'conversation_messages',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('conversation_id', sa.Uuid(), nullable=False),
        sa.Column(
            'direction',
            sa.Enum(
                'inbound',
                'outbound',
                name='conversation_message_direction',
                native_enum=False,
                create_constraint=True,
                length=10,
            ),
            nullable=False,
        ),
        sa.Column('inbound_message_id', sa.Uuid(), nullable=True),
        sa.Column('delivery_attempt_id', sa.Uuid(), nullable=True),
        sa.Column('message_id_header', sa.String(length=500), nullable=True),
        sa.Column('original_message_id', sa.String(length=1000), nullable=True),
        sa.Column('occurred_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            'association_status',
            sa.Enum(
                'linked',
                'ambiguous',
                'unmatched',
                name='conversation_message_association_status',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='linked',
            nullable=False,
        ),
        sa.Column('notes', sa.String(length=300), nullable=True),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ['conversation_id'],
            ['conversations.id'],
            name=op.f('fk_conversation_messages_conversation_id_conversations'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['delivery_attempt_id'],
            ['delivery_attempts.id'],
            name=op.f('fk_conversation_messages_delivery_attempt_id_delivery_attempts'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['inbound_message_id'],
            ['inbound_messages.id'],
            name=op.f('fk_conversation_messages_inbound_message_id_inbound_messages'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_conversation_messages_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_conversation_messages')),
        sa.UniqueConstraint(
            'inbound_message_id',
            name='uq_conversation_messages_inbound_message_id',
        ),
        sa.UniqueConstraint(
            'delivery_attempt_id',
            name='uq_conversation_messages_delivery_attempt_id',
        ),
    )
    op.create_index(
        'ix_conversation_messages_conversation_occurred',
        'conversation_messages',
        ['conversation_id', 'occurred_at'],
        unique=False,
    )
    op.create_index(
        'ix_conversation_messages_workspace_direction',
        'conversation_messages',
        ['workspace_id', 'direction'],
        unique=False,
    )

    op.create_table(
        'reply_classifications',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('conversation_id', sa.Uuid(), nullable=False),
        sa.Column('inbound_message_id', sa.Uuid(), nullable=True),
        sa.Column(
            'category',
            sa.Enum(
                'positive_interest',
                'negative_response',
                'referral',
                'request_information',
                'out_of_office',
                'unsubscribe',
                'complaint',
                'bounce_delivery_failure',
                'uncertain',
                name='reply_classification_category',
                native_enum=False,
                create_constraint=True,
                length=30,
            ),
            nullable=False,
        ),
        sa.Column(
            'source',
            sa.Enum(
                'manual',
                'rule',
                name='reply_classification_source',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='manual',
            nullable=False,
        ),
        sa.Column('confidence', sa.Float(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('reviewer_membership_id', sa.Uuid(), nullable=True),
        sa.Column('classified_at', sa.DateTime(timezone=True), nullable=False),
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
            ['conversation_id'],
            ['conversations.id'],
            name=op.f('fk_reply_classifications_conversation_id_conversations'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['inbound_message_id'],
            ['inbound_messages.id'],
            name=op.f('fk_reply_classifications_inbound_message_id_inbound_messages'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['reviewer_membership_id'],
            ['workspace_memberships.id'],
            name=op.f('fk_reply_classifications_reviewer_membership_id_workspace_memberships'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_reply_classifications_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_reply_classifications')),
        sa.UniqueConstraint(
            'conversation_id',
            'inbound_message_id',
            name='uq_reply_classifications_conversation_message',
        ),
    )
    op.create_index(
        'ix_reply_classifications_workspace_conversation',
        'reply_classifications',
        ['workspace_id', 'conversation_id'],
        unique=False,
    )

    op.add_column(
        'inbound_messages',
        sa.Column('conversation_id', sa.Uuid(), nullable=True),
    )
    op.create_foreign_key(
        op.f('fk_inbound_messages_conversation_id_conversations'),
        'inbound_messages',
        'conversations',
        ['conversation_id'],
        ['id'],
        ondelete='SET NULL',
    )

    op.add_column(
        'campaign_recipients',
        sa.Column('follow_up_blocked', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    )
    op.add_column(
        'campaign_recipients',
        sa.Column('follow_up_block_reason', sa.String(length=300), nullable=True),
    )
    op.add_column(
        'campaign_recipients',
        sa.Column('follow_up_blocked_at', sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        'campaign_recipients',
        sa.Column('last_reply_at', sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column('campaign_recipients', 'last_reply_at')
    op.drop_column('campaign_recipients', 'follow_up_blocked_at')
    op.drop_column('campaign_recipients', 'follow_up_block_reason')
    op.drop_column('campaign_recipients', 'follow_up_blocked')
    op.drop_constraint(
        op.f('fk_inbound_messages_conversation_id_conversations'),
        'inbound_messages',
        type_='foreignkey',
    )
    op.drop_column('inbound_messages', 'conversation_id')
    op.drop_index(
        'ix_reply_classifications_workspace_conversation',
        table_name='reply_classifications',
    )
    op.drop_table('reply_classifications')
    op.drop_index(
        'ix_conversation_messages_workspace_direction',
        table_name='conversation_messages',
    )
    op.drop_index(
        'ix_conversation_messages_conversation_occurred',
        table_name='conversation_messages',
    )
    op.drop_table('conversation_messages')
    op.drop_index(
        'ix_conversations_workspace_review',
        table_name='conversations',
    )
    op.drop_index(
        'ix_conversations_workspace_campaign',
        table_name='conversations',
    )
    op.drop_index(
        'ix_conversations_workspace_contact',
        table_name='conversations',
    )
    op.drop_index(
        'ix_conversations_workspace_status_last_message',
        table_name='conversations',
    )
    op.drop_table('conversations')
