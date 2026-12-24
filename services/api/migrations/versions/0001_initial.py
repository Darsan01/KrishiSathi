"""Initial schema (all core tables).

Creates tables from SQLAlchemy metadata so SQLite (local) and
PostgreSQL/PostGIS (production) share one definition. On PostgreSQL the
PostGIS extension is enabled when available; geometry columns can be added
in a later migration. NOTE: not yet executed against PostgreSQL/PostGIS in
this environment (no Docker) — verified on SQLite only.
"""
from alembic import op
import sqlalchemy as sa
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from app.database import Base
from app import models  # noqa: F401

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("CREATE EXTENSION IF NOT EXISTS postgis")
    Base.metadata.create_all(bind=bind)


def downgrade() -> None:
    Base.metadata.drop_all(bind=op.get_bind())
