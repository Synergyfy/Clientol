"""prospect search monitoring and Business Data Library search indexes

Revision ID: 0017_prospect_search_library_indexes
Revises: 0016_business_data_library
Create Date: 2026-12-23 16:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "0017_prospect_search_library_indexes"
down_revision: Union[str, Sequence[str], None] = "0016_business_data_library"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "prospect_search_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("actor_user_id", sa.Uuid(), nullable=True),
        sa.Column(
            "request_filters",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column(
            "library_result_count",
            sa.Integer(),
            server_default="0",
            nullable=False,
        ),
        sa.Column(
            "external_result_count",
            sa.Integer(),
            server_default="0",
            nullable=False,
        ),
        sa.Column("returned_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("total_results", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "external_sources",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column(
            "source_failures",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column(
            "search_duration_ms",
            sa.Integer(),
            server_default="0",
            nullable=False,
        ),
        sa.Column(
            "searched_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"], ["workspaces.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["actor_user_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_prospect_search_logs_workspace_searched",
        "prospect_search_logs",
        ["workspace_id", "searched_at"],
    )
    op.create_index(
        "ix_prospect_search_logs_searched",
        "prospect_search_logs",
        ["searched_at"],
    )
    op.create_index(
        "ix_organisations_normalized_name",
        "organisations",
        ["normalized_name"],
    )
    op.create_index(
        "ix_organisations_country_industry",
        "organisations",
        ["country", "industry"],
    )
    op.create_index(
        "ix_business_library_records_prospecting_status",
        "business_library_records",
        ["is_prospecting_allowed", "record_status"],
    )
    op.execute(
        "CREATE INDEX ix_organisations_library_search_vector ON organisations "
        "USING gin (to_tsvector('simple', concat_ws(' ', "
        "coalesce(name, ''), coalesce(trading_name, ''), "
        "coalesce(description, ''), coalesce(industry, ''), "
        "coalesce(sub_industry, ''), coalesce(city, ''), "
        "coalesce(region, ''), coalesce(country, ''), "
        "coalesce(email, ''), coalesce(website_url, ''), "
        "coalesce(normalized_domain, ''), coalesce(registration_number, ''), "
        "coalesce(lei, ''), coalesce(normalized_name, ''))))"
    )
    op.execute(
        "CREATE INDEX ix_business_library_records_search_vector ON "
        "business_library_records USING gin (to_tsvector('simple', "
        "concat_ws(' ', coalesce(business_category, ''), "
        "coalesce(business_status, ''), coalesce(source_name, ''))))"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_business_library_records_search_vector")
    op.execute("DROP INDEX IF EXISTS ix_organisations_library_search_vector")
    op.drop_index(
        "ix_business_library_records_prospecting_status",
        table_name="business_library_records",
    )
    op.drop_index(
        "ix_organisations_country_industry", table_name="organisations"
    )
    op.drop_index(
        "ix_organisations_normalized_name", table_name="organisations"
    )
    op.drop_index(
        "ix_prospect_search_logs_searched", table_name="prospect_search_logs"
    )
    op.drop_index(
        "ix_prospect_search_logs_workspace_searched",
        table_name="prospect_search_logs",
    )
    op.drop_table("prospect_search_logs")
