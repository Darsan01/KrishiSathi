"""Super admin hierarchy + AI Studio pipeline (tiny synthetic fixture images,
clearly test data only — never agricultural evidence)."""
import io, os, tempfile, time, uuid, zipfile
_tmp = tempfile.mkdtemp(prefix="krishi-test-sa-")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_tmp}/test.db")
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-0123456789")
os.environ.setdefault("UPLOAD_DIR", f"{_tmp}/uploads")
os.environ["ALLOW_PRIVILEGED_REGISTRATION"] = "true"
from fastapi.testclient import TestClient
from app.config import settings
from app.main import app
from app.database import SessionLocal
from app import models
from app.security import hash_password
settings.auth_rate_limit_per_minute = 1000
client = TestClient(app)

def make_user(role):
    email = f"sa-{role}-{uuid.uuid4().hex[:8]}@example.local"
    db = SessionLocal()
    u = models.User(email=email, password_hash=hash_password("Password123!"),
        first_name="T", last_name=role, role=role, language="en",
        is_active=True, preferences={}, onboarding_completed=True)
    db.add(u); db.commit(); uid = u.id; db.close()
    r = client.post("/api/v1/auth/login", json={"email": email, "password": "Password123!"})
    assert r.status_code == 200, r.text
    return {"id": uid, "email": email, "token": r.json()["access_token"]}
def auth(u): return {"Authorization": f"Bearer {u['token']}"}

def test_public_register_never_super_admin():
    r = client.post("/api/v1/auth/register", json={
        "email": f"pub-{uuid.uuid4().hex[:8]}@example.local", "password": "Password123!",
        "first_name": "P", "last_name": "Q", "role": "super_admin"})
    assert r.status_code == 201 and r.json()["user"]["role"] == "farmer"
    assert "super_admin:all" not in r.json()["user"]["permissions"]

def test_hierarchy_guards_and_overview():
    sa, pa, farmer = make_user("super_admin"), make_user("platform_administrator"), make_user("farmer")
    # platform admin cannot grant super_admin, cannot touch super admin, cannot self-promote
    assert client.patch(f"/api/v1/admin/users/{farmer['id']}/role", headers=auth(pa),
                        json={"role": "super_admin"}).status_code == 403
    assert client.patch(f"/api/v1/admin/users/{sa['id']}/role", headers=auth(pa),
                        json={"role": "farmer"}).status_code == 403
    assert client.patch(f"/api/v1/admin/users/{pa['id']}/role", headers=auth(pa),
                        json={"role": "super_admin"}).status_code == 403
    # farmer cannot see super overview; super can, real counts
    assert client.get("/api/v1/super-admin/overview", headers=auth(farmer)).status_code == 403
    ov = client.get("/api/v1/super-admin/overview", headers=auth(sa))
    assert ov.status_code == 200 and ov.json()["users_by_role"]["super_admin"] >= 1
    me = client.get("/api/v1/auth/me", headers=auth(sa)).json()
    assert "ai_studio:manage" in me["permissions"]
    # super grants super, then demotes the extra one
    assert client.patch(f"/api/v1/super-admin/users/{farmer['id']}", headers=auth(sa),
                        json={"role": "super_admin"}).status_code == 200
    assert client.patch(f"/api/v1/super-admin/users/{farmer['id']}", headers=auth(sa),
                        json={"role": "farmer"}).status_code == 200

def test_bootstrap_idempotent():
    from app.bootstrap_super_admin import bootstrap
    # a super_admin already exists in shared test DB -> refuses
    assert bootstrap(email="x@example.local", name="X Y", password="LongPassword123!")["created"] is False

def _fixture_zip():
    from PIL import Image
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for label, colour in [("healthy", (20, 160, 40)), ("blight", (150, 90, 30))]:
            for i in range(6):
                im = Image.new("RGB", (24, 24), tuple(min(255, c + i * 3) for c in colour))
                b = io.BytesIO(); im.save(b, format="PNG")
                z.writestr(f"{label}/img{i}.png", b.getvalue())
    return buf.getvalue()

def test_ai_studio_pipeline():
    sa, farmer = make_user("super_admin"), make_user("farmer")
    assert client.get("/api/v1/super-admin/ai/overview", headers=auth(farmer)).status_code == 403
    ds = client.post("/api/v1/super-admin/ai/datasets", headers=auth(sa), json={
        "name": "fixture-tea", "task": "tea_leaf_disease", "crop": "tea",
        "source": "synthetic test fixture", "licence": "test-only", "commercial_use": False})
    assert ds.status_code == 201, ds.text
    ds = ds.json()
    up = client.post(f"/api/v1/super-admin/ai/datasets/{ds['id']}/upload",
        headers=auth(sa), files={"file": ("data.zip", _fixture_zip(), "application/zip")})
    assert up.status_code == 200, up.text
    assert up.json()["class_count"] == 2 and up.json()["sample_count"] >= 10
    job = client.post("/api/v1/super-admin/ai/training-jobs", headers=auth(sa), json={
        "dataset_id": ds["id"], "architecture": "custom_cnn", "epochs": 8, "seed": 42})
    assert job.status_code == 201, job.text
    jid = job.json()["id"]
    for _ in range(100):
        j = client.get(f"/api/v1/super-admin/ai/training-jobs/{jid}", headers=auth(sa)).json()
        if j["status"] in ("completed", "failed", "cancelled"): break
        time.sleep(0.2)
    assert j["status"] == "completed", j
    assert 0.0 <= j["metrics"]["accuracy"] <= 1.0 and "epoch" in j["logs"]
    models_list = client.get("/api/v1/super-admin/ai/models", headers=auth(sa)).json()
    mine = [m for m in models_list if m["job_id"] == jid]
    assert mine and mine[0]["status"] == "experimental" and mine[0]["model_card"]
    mid = mine[0]["id"]
    assert client.post(f"/api/v1/super-admin/ai/models/{mid}/deploy",
                       headers=auth(sa)).status_code == 409  # must approve first
    assert client.post(f"/api/v1/super-admin/ai/models/{mid}/approve",
                       headers=auth(sa)).json()["status"] == "approved"
    assert client.post(f"/api/v1/super-admin/ai/models/{mid}/deploy",
                       headers=auth(sa)).json()["status"] == "production"
    assert client.post(f"/api/v1/super-admin/ai/models/{mid}/archive",
                       headers=auth(sa)).json()["status"] == "archived"

def test_training_missing_files_fails_honestly():
    sa = make_user("super_admin")
    ds = client.post("/api/v1/super-admin/ai/datasets", headers=auth(sa), json={
        "name": "empty", "source": "none", "licence": "test"}).json()
    job = client.post("/api/v1/super-admin/ai/training-jobs", headers=auth(sa),
                      json={"dataset_id": ds["id"], "architecture": "logistic_regression"}).json()
    for _ in range(50):
        j = client.get(f"/api/v1/super-admin/ai/training-jobs/{job['id']}", headers=auth(sa)).json()
        if j["status"] in ("completed", "failed"): break
        time.sleep(0.2)
    assert j["status"] == "failed" and "dataset_files_missing" in (j["failure_reason"] or "")
