"""sender accounts

Revision ID: 0008_sender_accounts
Revises: 0007_outreach_foundation
Create Date: 2026-12-05 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0008_sender_accounts'
down_revision: Union[str, Sequence[str], None] = '0007_outreach_foundation'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'sender_accounts',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('workspace_id', sa.Uuid(), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('smtp_host', sa.String(length=255), nullable=False),
        sa.Column('smtp_port', sa.Integer(), nullable=False),
        sa.Column(
            'security_mode',
            sa.Enum(
                'starttls',
                'implicit_tls',
                'plaintext',
                name='smtp_security_mode',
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
                name='smtp_auth_mode',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            nullable=False,
        ),
        sa.Column('username', sa.String(length=320), nullable=True),
        sa.Column('encrypted_credentials', sa.Text(), nullable=True),
        sa.Column('credential_key_id', sa.String(length=32), nullable=True),
        sa.Column('from_email', sa.String(length=320), nullable=False),
        sa.Column('from_name', sa.String(length=200), nullable=True),
        sa.Column('reply_to_email', sa.String(length=320), nullable=True),
        sa.Column(
            'connection_status',
            sa.Enum(
                'pending_configuration',
                'untested',
                'connected',
                'failed',
                name='sender_connection_status',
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
                name='sender_account_status',
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default='active',
            nullable=False,
        ),
        sa.Column(
            'identity_status',
            sa.Enum(
                'not_verified',
                name='sender_identity_status',
                native_enum=False,
                create_constraint=True,
                length=30,
            ),
            server_default='not_verified',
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
                'server_rejection',
                'invalid_configuration',
                'encryption_configuration',
                'connection_error',
                'unknown',
                name='smtp_failure_category',
                native_enum=False,
                create_constraint=True,
                length=40,
            ),
            nullable=True,
        ),
        sa.Column('last_failure_message', sa.String(length=300), nullable=True),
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
            'smtp_port >= 1 AND smtp_port <= 65535',
            name=op.f('ck_sender_accounts_port_range'),
        ),
        sa.CheckConstraint(
            "name <> ''",
            name=op.f('ck_sender_accounts_name_not_empty'),
        ),
        sa.CheckConstraint(
            "smtp_host <> ''",
            name=op.f('ck_sender_accounts_host_not_empty'),
        ),
        sa.CheckConstraint(
            "from_email <> ''",
            name=op.f('ck_sender_accounts_from_email_not_empty'),
        ),
        sa.ForeignKeyConstraint(
            ['created_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_sender_accounts_created_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['updated_by_membership_id'],
            ['workspace_memberships.id'],
            name=op.f(
                'fk_sender_accounts_updated_by_membership_id_workspace_memberships'
            ),
            ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['workspace_id'],
            ['workspaces.id'],
            name=op.f('fk_sender_accounts_workspace_id_workspaces'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_sender_accounts')),
    )
    op.create_index(
        'ix_sender_accounts_workspace_connection',
        'sender_accounts',
        ['workspace_id', 'connection_status'],
        unique=False,
    )
    op.create_index(
        'ix_sender_accounts_workspace_account',
        'sender_accounts',
        ['workspace_id', 'account_status'],
        unique=False,
    )
    op.create_index(
        'ix_sender_accounts_workspace_created',
        'sender_accounts',
        ['workspace_id', 'created_at'],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        'ix_sender_accounts_workspace_created',
        table_name='sender_accounts',
    )
    op.drop_index(
        'ix_sender_accounts_workspace_account',
        table_name='sender_accounts',
    )
    op.drop_index(
        'ix_sender_accounts_workspace_connection',
        table_name='sender_accounts',
    )
    op.drop_table('sender_accounts')
