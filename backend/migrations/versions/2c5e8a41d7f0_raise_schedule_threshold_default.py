"""raise schedule threshold default

Revision ID: 2c5e8a41d7f0
Revises: 7bdaffe409bc
Create Date: 2026-12-23 02:00:00

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "2c5e8a41d7f0"
down_revision: Union[str, Sequence[str], None] = "7bdaffe409bc"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column("monitor_schedules", "threshold", server_default=sa.text("0.40"))


def downgrade() -> None:
    op.alter_column("monitor_schedules", "threshold", server_default=sa.text("0.12"))
