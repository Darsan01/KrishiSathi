"""Phase 2: community comments/likes, orders, expert reply, product stock.

New tables are created from metadata; new columns on existing tables are
added only when missing, so upgrading a local SQLite DB is safe. The app
also performs the same column check at startup for paste-over upgrades.
"""
from alembic import op
import sqlalchemy as sa
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from app.database import Base
from app import models  # noqa: F401

revision = "0002_phase2"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)
    inspector = sa.inspect(bind)
    wanted = {
        "expert_requests": {"reply": sa.Text(), "replied_by": sa.String(36),
                            "replied_at": sa.DateTime(timezone=True)},
        "products": {"stock_quantity": sa.Integer()},
    }
    for table, columns in wanted.items():
        existing = {c["name"] for c in inspector.get_columns(table)}
        for name, ddl in columns.items():
            if name not in existing:
                op.add_column(table, sa.Column(name, ddl, nullable=True))


def downgrade() -> None:
    for table in ("orders", "community_likes", "community_comments"):
        op.drop_table(table)
