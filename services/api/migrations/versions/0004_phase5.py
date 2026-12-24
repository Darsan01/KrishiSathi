"""Phase 5: finance + harvest tables, diagnosis verification columns.

New tables via create_all (existing-DB safe); verification columns added
only when missing, matching the app's startup _ensure_phase2_columns path.
"""
from alembic import op
import sqlalchemy as sa
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from app.database import Base
from app import models  # noqa: F401

revision = "0004_phase5"
down_revision = "0003_phase3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)
    inspector = sa.inspect(bind)
    existing = {c["name"] for c in inspector.get_columns("diagnoses")}
    for name, ddl in (("verified_label", "VARCHAR(100)"),
                      ("verified_by", "VARCHAR(36)"),
                      ("verified_at", "TIMESTAMP")):
        if name not in existing:
            op.execute(f"ALTER TABLE diagnoses ADD COLUMN {name} {ddl}")


def downgrade() -> None:
    for table in ("harvest_records", "finance_records"):
        op.drop_table(table)
