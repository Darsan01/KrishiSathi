"""Phase 3: learning progress + user sessions tables.

New tables only; create_all is existing-DB safe (CREATE TABLE IF NOT EXISTS).
The app also creates them at startup for paste-over local upgrades.
"""
from alembic import op
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from app.database import Base
from app import models  # noqa: F401

revision = "0003_phase3"
down_revision = "0002_phase2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    Base.metadata.create_all(bind=op.get_bind())


def downgrade() -> None:
    for table in ("user_sessions", "learning_progress"):
        op.drop_table(table)
