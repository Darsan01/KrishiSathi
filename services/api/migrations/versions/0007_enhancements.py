"""Enhancements: soil lab reports, satellite observations, irrigation
records, farm/plot boundary_geojson + plot aspect.

New tables via create_all; boundary/aspect columns added if missing
(existing-DB safe, mirroring _ensure_enhancement_columns in main.py).
"""
from alembic import op
from sqlalchemy import inspect, text
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from app.database import Base
from app import models  # noqa: F401

revision = "0007_enhancements"
down_revision = "0006_farm_members"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)
    inspector = inspect(bind)
    wanted = {"farms": {"boundary_geojson": "TEXT"},
              "plots": {"boundary_geojson": "TEXT", "aspect_deg": "FLOAT"}}
    for table, columns in wanted.items():
        existing = {c["name"] for c in inspector.get_columns(table)}
        for name, ddl in columns.items():
            if name not in existing:
                op.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))


def downgrade() -> None:
    op.drop_table("irrigation_records")
    op.drop_table("satellite_observations")
    op.drop_table("soil_lab_reports")
