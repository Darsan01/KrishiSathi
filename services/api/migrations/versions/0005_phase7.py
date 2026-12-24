"""Phase 7: calibration records table, expert assignment columns.

New table via create_all (existing-DB safe); assignment columns added
only when missing, matching the app's startup ensure-columns path.
"""
from alembic import op
import sqlalchemy as sa
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from app.database import Base
from app import models  # noqa: F401

revision = "0005_phase7"
down_revision = "0004_phase5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)
    inspector = sa.inspect(bind)
    existing = {c["name"] for c in inspector.get_columns("expert_requests")}
    for name, ddl in (("assigned_to", "VARCHAR(36)"),
                      ("assigned_at", "TIMESTAMP")):
        if name not in existing:
            op.execute(f"ALTER TABLE expert_requests ADD COLUMN {name} {ddl}")


def downgrade() -> None:
    op.drop_table("calibration_records")
