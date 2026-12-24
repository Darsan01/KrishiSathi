"""Final roles phase: farm_members table (owner-managed farm sharing).

New table via create_all (existing-DB safe, like earlier phases).
"""
from alembic import op
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from app.database import Base
from app import models  # noqa: F401

revision = "0006_farm_members"
down_revision = "0005_phase7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)


def downgrade() -> None:
    op.drop_table("farm_members")
