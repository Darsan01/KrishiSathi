"""Secure one-time Super Admin bootstrap: python -m app.bootstrap_super_admin
Interactive getpass, or env SUPER_ADMIN_EMAIL/SUPER_ADMIN_NAME/SUPER_ADMIN_PASSWORD
for deployment. Idempotent: refuses if a super_admin already exists unless
--allow-additional with existing super admin credentials is NOT supported here;
additional super admins are granted by an existing super admin in the UI/API.
No hardcoded password, no public API."""
from __future__ import annotations
import getpass, os, sys
from sqlalchemy import select
from . import models
from .database import Base, SessionLocal, engine
from .security import hash_password

def bootstrap(email=None, name=None, password=None) -> dict:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        existing = db.scalar(select(models.User).where(models.User.role == "super_admin"))
        if existing:
            return {"created": False, "reason": "super_admin_already_exists",
                    "email": existing.email}
        email = (email or os.getenv("SUPER_ADMIN_EMAIL") or input("Super admin email: ")).strip().lower()
        name = name or os.getenv("SUPER_ADMIN_NAME") or input("Full name: ")
        password = password or os.getenv("SUPER_ADMIN_PASSWORD")
        if not password:
            password = getpass.getpass("Password: ")
            if password != getpass.getpass("Confirm password: "):
                raise SystemExit("Passwords do not match")
        if len(password) < 12:
            raise SystemExit("Password must be at least 12 characters")
        first, _, last = name.partition(" ")
        user = models.User(email=email, password_hash=hash_password(password),
            first_name=first or "Super", last_name=last or "Admin",
            role="super_admin", language="en", is_active=True,
            preferences={}, onboarding_completed=True)
        db.add(user); db.flush()
        db.add(models.AuditLog(actor_id=user.id, action="super_admin.bootstrap",
                               entity_type="user", entity_id=user.id, details={}))
        db.commit()
        print(f"Super Admin created: {email}")
        return {"created": True, "email": email, "id": user.id}
    finally:
        db.close()

if __name__ == "__main__":
    bootstrap()
