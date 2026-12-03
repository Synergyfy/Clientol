"""Empty baseline migration.

Revision ID: 0001_baseline
Revises:
Create Date: 2026-12-03

No domain tables are created in Batch 0.3. This baseline establishes the
Alembic version history so the first domain migration has a stable parent.
"""

from typing import Sequence, Union

revision: str = "0001_baseline"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
