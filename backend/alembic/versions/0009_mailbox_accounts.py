"""mailbox accounts and inbound messages

Revision ID: 0009_mailbox_accounts
Revises: 0008_sender_accounts
Create Date: 2026-12-06 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = '0009_mailbox_accounts'
down_revision: Union[str, Sequence[str], None] = '0008_sender_accounts'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'mailbox_accounts',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('sender_account_id', sa.Uuid(), nullable=True),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('imap_host', sa.String(length=255), nullable=False),
        sa.Column('imap_port', sa.Integer(), nullable=False),
        sa.Column(
            'security_mode',
            sa.Enum(
                'implicit_tls',
                'starttls',
                'plaintext',
                name='imap_security_mode',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            nullable=False,
        ),
        sa.Column(
            'auth_mode',
            sa.Enum(
                'none',
                'password',
                name='imap_auth_mode',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            nullable=False,
        ),
        sa.Column('username', sa.String(length=320), nullable=True),
        sa.Column('encrypted_credentials', sa.Text(), nullable=True),
        sa.Column('credential_key_id', sa.String(length=32), nullable=True),
        sa.Column('mailbox', sa.String(length=255), server_default='INBOX', nullable=False),
        sa.Column(
            'connection_status',
            sa.Enum(
                'pending_configuration',
                'untested',
                'connected',
                'failed',
                name='mailbox_connection_status',
                native_enum=False,
                create_constraint=True,
                length=30,
            ),
            server_default='pending_configuration',
            nullable=False,
        ),
        sa.Column(
            'account_status',
            sa.Enum(
                'active',
                'suspended',
                name='mailbox_account_status',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='active',
            nullable=False,
        ),
        sa.Column('last_tested_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_success_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            'last_failure_category',
            sa.Enum(
                'dns_resolution',
                'connection_refused',
                'connection_timeout',
                'tls_failure',
                'authentication_failure',
                'mailbox_unavailable',
                'invalid_configuration',
                'encryption_configuration',
                'connection_error',
                'parse_error',
                'unknown',
                name='imap_failure_category',
                native_enum=False,
                create_constraint=True,
                length=40,
            ),
            nullable=True,
        ),
        sa.Column('last_failure_message', sa.String(length=300), nullable=True),
        sa.Column('last_retrieval_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            'last_retrieval_message_count',
            sa.Integer(),
            server_default=sa.text('0'),
            nullable=False,
        ),
        sa.Column(
            'last_retrieval_error_category',
            sa.String(length=50),
            nullable=True,
        ),
        sa.Column('last_retrieval_error_message', sa.String(length=300), nullable=True),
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
            'imap_port >= 1 AND imap_port <= 65535',
            name=op.f('ck_mailbox_accounts_port_range'),
        ),
        sa.CheckConstraint(
            "name <> ''",
            name=op.f('ck_mailbox_accounts_name_not_empty'),
        ),
        sa.CheckConstraint(
            "imap_host <> ''",
            name=op.f('ck_mailbox_accounts_host_not_empty'),
        ),
        sa.CheckConstraint(
            "mailbox <> ''",
            name=op.f('ck_mailbox_accounts_mailbox_not_empty'),
        ),
        sa.ForeignKeyConstraint(
            ['created_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_mailbox_accounts_created_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['sender_account_id'],
            ['sender_accounts.id'],
            name=op.f('fk_mailbox_accounts_sender_account_id_sender_accounts'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['updated_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_mailbox_accounts_updated_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_mailbox_accounts_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_mailbox_accounts')),
    )
    op.create_index(
        'ix_mailbox_accounts_workspace_connection',
        'mailbox_accounts',
        ['workspace_id', 'connection_status'],
        unique=False,
    )
    op.create_index(
        'ix_mailbox_accounts_workspace_account',
        'mailbox_accounts',
        ['workspace_id', 'account_status'],
        unique=False,
    )
    op.create_index(
        'ix_mailbox_accounts_workspace_created',
        'mailbox_accounts',
        ['workspace_id', 'created_at'],
        unique=False,
    )

    op.create_table(
        'inbound_messages',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('mailbox_account_id', sa.Uuid(), nullable=False),
        sa.Column('uidvalidity', sa.Integer(), nullable=False),
        sa.Column('uid', sa.BigInteger(), nullable=False),
        sa.Column('message_id', sa.String(length=1000), nullable=True),
        sa.Column('in_reply_to', sa.String(length=1000), nullable=True),
        sa.Column('references', sa.Text(), nullable=True),
        sa.Column('from_email', sa.String(length=320), nullable=True),
        sa.Column('from_name', sa.String(length=300), nullable=True),
        sa.Column(
            'to_emails',
            postgresql.ARRAY(sa.String(length=320)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column(
            'cc_emails',
            postgresql.ARRAY(sa.String(length=320)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column('subject', sa.String(length=1000), server_default='', nullable=False),
        sa.Column('message_date', sa.DateTime(timezone=True), nullable=True),
        sa.Column('body_text', sa.Text(), server_default='', nullable=False),
        sa.Column('size_bytes', sa.Integer(), nullable=True),
        sa.Column(
            'processing_status',
            sa.Enum(
                'received',
                'parsed',
                'failed',
                name='inbound_message_status',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='received',
            nullable=False,
        ),
        sa.Column('parse_error_category', sa.String(length=50), nullable=True),
        sa.Column('parse_error_message', sa.String(length=300), nullable=True),
        sa.Column('contact_id', sa.Uuid(), nullable=True),
        sa.Column('sender_account_id', sa.Uuid(), nullable=True),
        sa.Column('retrieved_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.CheckConstraint(
            'uidvalidity > 0',
            name=op.f('ck_inbound_messages_uidvalidity_positive'),
        ),
        sa.CheckConstraint(
            'uid > 0',
            name=op.f('ck_inbound_messages_uid_positive'),
        ),
        sa.ForeignKeyConstraint(
            ['contact_id'],
            ['contacts.id'],
            name=op.f('fk_inbound_messages_contact_id_contacts'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['mailbox_account_id'],
            ['mailbox_accounts.id'],
            name=op.f('fk_inbound_messages_mailbox_account_id_mailbox_accounts'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['sender_account_id'],
            ['sender_accounts.id'],
            name=op.f('fk_inbound_messages_sender_account_id_sender_accounts'),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_inbound_messages_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_inbound_messages')),
        sa.UniqueConstraint(
            'mailbox_account_id',
            'uidvalidity',
            'uid',
            name='uq_inbound_messages_mailbox_uid',
        ),
    )
    op.create_index(
        'ix_inbound_messages_workspace_retrieved',
        'inbound_messages',
        ['workspace_id', 'retrieved_at'],
        unique=False,
    )
    op.create_index(
        'ix_inbound_messages_mailbox_uid',
        'inbound_messages',
        ['mailbox_account_id', 'uidvalidity', 'uid'],
        unique=False,
    )
    op.create_index(
        'ix_inbound_messages_message_id',
        'inbound_messages',
        ['message_id'],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index('ix_inbound_messages_message_id', table_name='inbound_messages')
    op.drop_index('ix_inbound_messages_mailbox_uid', table_name='inbound_messages')
    op.drop_index(
        'ix_inbound_messages_workspace_retrieved',
        table_name='inbound_messages',
    )
    op.drop_table('inbound_messages')
    op.drop_index(
        'ix_mailbox_accounts_workspace_created',
        table_name='mailbox_accounts',
    )
    op.drop_index(
        'ix_mailbox_accounts_workspace_account',
        table_name='mailbox_accounts',
    )
    op.drop_index(
        'ix_mailbox_accounts_workspace_connection',
        table_name='mailbox_accounts',
    )
    op.drop_table('mailbox_accounts')
