"""Phase-3 backend tests: analytics, report export, learning progress,
order stock workflow, assistant locales, sessions, crop profiles."""
import os
import tempfile
import uuid

_tmp = tempfile.mkdtemp(prefix="chiya-test3-")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_tmp}/test3.db")
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-0123456789")
os.environ.setdefault("UPLOAD_DIR", f"{_tmp}/uploads")
os.environ["ALLOW_PRIVILEGED_REGISTRATION"] = "true"

from fastapi.testclient import TestClient  # noqa: E402

from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402
from app.security import create_refresh_token  # noqa: E402
from types import SimpleNamespace  # noqa: E402
from app.suitability import assess  # noqa: E402

settings.auth_rate_limit_per_minute = 1000
client = TestClient(app)


def register(role="farmer"):
    email = f"p3-{uuid.uuid4().hex[:10]}@example.local"
    r = client.post("/api/v1/auth/register", json={
        "email": email, "password": "Password123!", "first_name": "Phase",
        "last_name": "Three", "district": "Ilam", "language": "en", "role": role})
    assert r.status_code == 201, r.text
    return email, r.json()


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_learning_progress_and_analytics_and_reports():
    _, body = register()
    token = body["access_token"]
    farm = client.post("/api/v1/farms", headers=auth(token),
                       json={"name": "P3 Farm", "district": "Ilam"}).json()
    client.post(f"/api/v1/farms/{farm['id']}/plots", headers=auth(token),
                json={"name": "Plot A", "crop": "tea"})
    client.post("/api/v1/tasks", headers=auth(token),
                json={"title": "Prune", "farm_id": farm["id"]})
    lessons = client.get("/api/v1/learning/lessons", headers=auth(token)).json()
    assert lessons and lessons[0]["completed"] is False
    lid = lessons[0]["id"]
    r = client.post(f"/api/v1/learning/lessons/{lid}/complete", headers=auth(token))
    assert r.status_code == 200 and r.json()["completed"] is True
    # idempotent
    assert client.post(f"/api/v1/learning/lessons/{lid}/complete",
                       headers=auth(token)).status_code == 200
    assert client.post("/api/v1/learning/lessons/nope/complete",
                       headers=auth(token)).status_code == 404
    progress = client.get("/api/v1/learning/progress", headers=auth(token)).json()
    assert progress["completed"] == [lid]
    assert progress["total_lessons"] == len(lessons)
    assert 0 < progress["percent"] <= 100
    lessons = client.get("/api/v1/learning/lessons", headers=auth(token)).json()
    assert lessons[0]["completed"] is True

    summary = client.get("/api/v1/analytics/summary", headers=auth(token)).json()
    assert summary["farms"] == 1 and summary["plots"] == 1
    assert summary["tasks_total"] == 1 and summary["tasks_by_status"]
    assert summary["learning_completed"] == 1
    assert len(summary["monthly"]["diagnoses"]) == 6
    assert len(summary["monthly"]["tasks"]) == 6
    assert summary["monthly"]["tasks"][-1]["count"] == 1

    r = client.get("/api/v1/export/report.csv", headers=auth(token))
    assert r.status_code == 200 and "section,metric,value" in r.text
    assert "farms" in r.text
    r = client.get("/api/v1/export/report.pdf", headers=auth(token))
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("application/pdf")
    assert r.content.startswith(b"%PDF-") and b"%%EOF" in r.content
    assert b"Chiya Sathi farm report" in r.content


def test_order_stock_decrement_patch_and_cancel_restores():
    _, seller = register()
    _, buyer = register()
    _, stranger = register()
    product = client.post("/api/v1/products", headers=auth(seller["access_token"]),
                          json={"name": "Saplings", "price": 100, "category": "plants",
                                "stock_quantity": 5}).json()
    order = client.post("/api/v1/orders", headers=auth(buyer["access_token"]),
                        json={"items": [{"product_id": product["id"], "quantity": 2},
                                        {"product_id": product["id"], "quantity": 1}]})
    assert order.status_code == 201, order.text
    order = order.json()
    products = client.get("/api/v1/products", headers=auth(buyer["access_token"])).json()
    mine = [p for p in products if p["id"] == product["id"]][0]
    assert mine["stock_quantity"] == 2  # 5 - 3 aggregated
    # buyer/stranger cannot update; seller can
    assert client.patch(f"/api/v1/orders/{order['id']}",
                        headers=auth(buyer["access_token"]),
                        json={"status": "confirmed"}).status_code == 403
    assert client.patch(f"/api/v1/orders/{order['id']}",
                        headers=auth(stranger["access_token"]),
                        json={"status": "confirmed"}).status_code == 403
    r = client.patch(f"/api/v1/orders/{order['id']}",
                     headers=auth(seller["access_token"]),
                     json={"status": "confirmed"})
    assert r.status_code == 200 and r.json()["status"] == "confirmed"
    r = client.patch(f"/api/v1/orders/{order['id']}",
                     headers=auth(seller["access_token"]),
                     json={"status": "cancelled"})
    assert r.status_code == 200
    products = client.get("/api/v1/products", headers=auth(buyer["access_token"])).json()
    mine = [p for p in products if p["id"] == product["id"]][0]
    assert mine["stock_quantity"] == 5  # restored once
    # closed order cannot reopen / restore twice
    assert client.patch(f"/api/v1/orders/{order['id']}",
                        headers=auth(seller["access_token"]),
                        json={"status": "confirmed"}).status_code == 409
    # admin can patch another order
    _, admin = register(role="platform_administrator")
    order2 = client.post("/api/v1/orders", headers=auth(buyer["access_token"]),
                         json={"items": [{"product_id": product["id"],
                                          "quantity": 1}]}).json()
    r = client.patch(f"/api/v1/orders/{order2['id']}",
                     headers=auth(admin["access_token"]),
                     json={"status": "shipped"})
    assert r.status_code == 200 and r.json()["status"] == "shipped"


def test_assistant_locales():
    _, body = register()
    token = body["access_token"]
    for locale, marker in (("ne", "चिया"), ("hi", "चाय")):
        r = client.post("/api/v1/assistant/ask", headers=auth(token),
                        json={"question": "What soil pH is best for tea?",
                              "locale": locale})
        assert r.status_code == 200, r.text
        assert marker in r.json()["answer"]
        assert "4.5-5.5" in r.json()["answer"]
        assert r.json()["citations"]  # citations unchanged
        assert r.json()["locale"] == locale
    r = client.post("/api/v1/assistant/ask", headers=auth(token),
                    json={"question": "pesticide dosage?", "locale": "ne"})
    assert "सक्दिनँ" in r.json()["answer"]


def test_sessions_refresh_rotation_and_revoke():
    email, body = register()
    token, refresh = body["access_token"], body["refresh_token"]
    sessions = client.get("/api/v1/auth/sessions", headers=auth(token)).json()
    assert len(sessions) == 1 and sessions[0]["revoked"] is False
    assert "refresh_token_hash" not in sessions[0]
    # refresh rotates: old token then rejected
    r = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh})
    assert r.status_code == 200, r.text
    new_refresh = r.json()["refresh_token"]
    assert client.post("/api/v1/auth/refresh",
                       json={"refresh_token": refresh}).status_code == 401
    # revoke the live session -> its refresh token stops working
    sessions = client.get("/api/v1/auth/sessions", headers=auth(token)).json()
    live = [s for s in sessions if not s["revoked"]]
    assert len(live) == 1
    r = client.delete(f"/api/v1/auth/sessions/{live[0]['id']}", headers=auth(token))
    assert r.status_code == 200
    assert client.post("/api/v1/auth/refresh",
                       json={"refresh_token": new_refresh}).status_code == 401
    # token with no session record (pre-Phase-3 style) is rejected securely
    me = client.get("/api/v1/auth/me", headers=auth(token)).json()
    orphan = create_refresh_token(me["id"], me["role"])
    assert client.post("/api/v1/auth/refresh",
                       json={"refresh_token": orphan}).status_code == 401
    # other user's session id is not visible/revocable
    _, other = register()
    assert client.delete(f"/api/v1/auth/sessions/{live[0]['id']}",
                         headers=auth(other["access_token"])).status_code == 404


def test_crop_profiles_verified():
    sample = SimpleNamespace(ph=5.0, annual_rainfall_mm=2500, mean_temp_c=18,
                             elevation_m=1500, drainage="good",
                             texture="clay loam", depth_cm=120)
    for crop in ("cardamom", "ginger", "maize", "rice"):
        result = assess(sample, crop)
        assert result["profile_status"] == "verified", crop
        assert result["classification"] != "insufficient_data", crop
        assert result["sources"], crop
    assert assess(sample, "vegetables")["classification"] == "insufficient_data"
