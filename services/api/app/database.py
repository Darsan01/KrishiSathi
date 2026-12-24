"""SQLAlchemy engine/session. SQLite for local dev; PostgreSQL (+PostGIS) via
DATABASE_URL in production. Models use portable types (String UUIDs, JSON) so
the same schema runs on both; geometry columns can be added with PostGIS in a
later migration without changing application code paths."""
from __future__ import annotations

from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from .config import settings

_connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}

engine = create_engine(settings.database_url, connect_args=_connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
