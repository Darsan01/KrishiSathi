"""Phase-2 backend tests: assistant, learning, community, orders, expert,
admin stats, weather mapping, TOTP 2FA and seeded admin."""
import os
import tempfile
import uuid

_tmp = tempfile.mkdtemp(prefix="chiya-test2-")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_tmp}/test.db")
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-0123456789")
os.environ.setdefault("UPLOAD_DIR", f"{_tmp}/uploads")
os.environ["ALLOW_PRIVILEGED_REGISTRATION"] = "true"
os.environ.pop("WEATHER_API_KEY", None)
os.environ.pop("OPENWEATHER_API_KEY", None)

from fastapi.testclient import TestClient  # noqa: E402

from app import totp  # noqa: E402
from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402
import app.main as main_module  # noqa: E402

settings.auth_rate_limit_per_minute = 1000  # many test registrations
client = TestClient(app)


def register(role="farmer"):
    email = f"p2-{uuid.uuid4().hex[:10]}@example.local"
    r = client.post("/api/v1/auth/register", json={
        "email": email, "password": "Password123!", "first_name": "Phase",
        "last_name": "Two", "district": "Ilam", "language": "en", "role": role})
    assert r.status_code == 201, r.text
    return email, r.json()["access_token"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_assistant_extractive_and_honest():
    _, token = register()
    r = client.post("/api/v1/assistant/ask", headers=auth(token),
                    json={"question": "What soil pH is best for tea?"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "ok" and "4.5-5.5" in body["answer"]
    assert body["citations"] and body["confidence"] > 0
    r = client.post("/api/v1/assistant/ask", headers=auth(token),
                    json={"question": "How much pesticide dosage should I spray?"})
    assert "cannot calculate" in r.json()["answer"]
    r = client.post("/api/v1/assistant/ask", headers=auth(token),
                    json={"question": "Who won the football match yesterday?"})
    assert r.json()["status"] == "insufficient_knowledge"
    assert r.json()["citations"] == []


def test_learning_lessons():
    _, token = register()
    r = client.get("/api/v1/learning/lessons", headers=auth(token))
    assert r.status_code == 200 and len(r.json()) >= 5
    first = r.json()[0]
    r = client.get(f"/api/v1/learning/lessons/{first['id']}", headers=auth(token))
    assert r.status_code == 200 and r.json()["body"]
    assert client.get("/api/v1/learning/lessons/nope",
                      headers=auth(token)).status_code == 404


def test_community_comments_and_like_toggle():
    _, token = register()
    _, other = register()
    post = client.post("/api/v1/community", headers=auth(token),
                       json={"title": "Pruning", "body": "When do you prune?"}).json()
    assert post["comment_count"] == 0 and post["like_count"] == 0
    r = client.post(f"/api/v1/community/posts/{post['id']}/comments",
                    headers=auth(other), json={"body": "After harvest."})
    assert r.status_code == 201, r.text
    comments = client.get(f"/api/v1/community/posts/{post['id']}/comments",
                          headers=auth(token)).json()
    assert len(comments) == 1 and comments[0]["body"] == "After harvest."
    r = client.post(f"/api/v1/community/posts/{post['id']}/like", headers=auth(other))
    assert r.json() == {"post_id": post["id"], "liked": True, "like_count": 1}
    r = client.post(f"/api/v1/community/posts/{post['id']}/like", headers=auth(other))
    assert r.json()["liked"] is False and r.json()["like_count"] == 0
    listed = client.get("/api/v1/community", headers=auth(token)).json()
    mine = [p for p in listed if p["id"] == post["id"]][0]
    assert mine["comment_count"] == 1


def test_orders_pending_payment_and_stock():
    _, token = register()
    _, other = register()
    product = client.post("/api/v1/products", headers=auth(token), json={
        "name": "Organic manure 10kg", "price": 500, "stock_quantity": 2}).json()
    r = client.post("/api/v1/orders", headers=auth(other), json={
        "items": [{"product_id": product["id"], "quantity": 3}]})
    assert r.status_code == 409
    r = client.post("/api/v1/orders", headers=auth(other), json={
        "items": [{"product_id": product["id"], "quantity": 2}]})
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "pending_payment" and r.json()["total"] == 1000
    assert len(client.get("/api/v1/orders", headers=auth(other)).json()) == 1
    assert client.get("/api/v1/orders", headers=auth(token)).json() == []


def test_expert_reply_workflow_and_admin_stats():
    _, farmer = register()
    _, expert = register(role="agricultural_expert")
    req = client.post("/api/v1/expert-requests", headers=auth(farmer), json={
        "topic": "Leaf spots", "message": "Brown patches spreading"}).json()
    r = client.patch(f"/api/v1/expert-requests/{req['id']}", headers=auth(farmer),
                     json={"reply": "self reply"})
    assert r.status_code == 403
    r = client.patch(f"/api/v1/expert-requests/{req['id']}", headers=auth(expert),
                     json={"reply": "Send close-up photos; check drainage first."})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "answered" and "drainage" in r.json()["reply"]
    assert client.get("/api/v1/admin/stats", headers=auth(farmer)).status_code == 403
    _, admin = register(role="platform_administrator")
    r = client.get("/api/v1/admin/stats", headers=auth(admin))
    assert r.status_code == 200
    assert r.json()["users"] >= 3 and r.json()["posts"] >= 1


def test_weather_mapping_with_key(monkeypatch):
    _, token = register()
    settings.weather_api_key = None
    r = client.get("/api/v1/weather?latitude=26.9&longitude=87.9", headers=auth(token))
    assert r.json()["status"] == "not_configured"

    class FakeResp:
        def raise_for_status(self):
            pass

        def json(self):
            return {"name": "Ilam", "main": {"temp": 21.5, "feels_like": 21.0,
                    "humidity": 78, "pressure": 1012},
                    "wind": {"speed": 2.5}, "rain": {"1h": 0.4},
                    "weather": [{"main": "Rain", "description": "light rain"}]}

    monkeypatch.setattr(main_module.httpx, "get", lambda *a, **k: FakeResp())
    settings.weather_api_key = "test-key"
    try:
        r = client.get("/api/v1/weather?latitude=26.9&longitude=87.9",
                       headers=auth(token))
        assert r.status_code == 200, r.text
        assert r.json()["temperature_c"] == 21.5
        assert r.json()["humidity_percent"] == 78
        assert r.json()["place"] == "Ilam"
    finally:
        settings.weather_api_key = None


def test_totp_2fa_login_flow():
    email, token = register()
    r = client.post("/api/v1/auth/2fa/setup", headers=auth(token))
    assert r.status_code == 200, r.text
    secret = r.json()["secret"]
    assert r.json()["otpauth_url"].startswith("otpauth://totp/")
    code = totp.current_code(secret)
    assert client.post("/api/v1/auth/2fa/verify", headers=auth(token),
                       json={"code": "000000"}).status_code in (200, 401)
    r = client.post("/api/v1/auth/2fa/verify", headers=auth(token),
                    json={"code": code})
    assert r.status_code == 200 and r.json()["enabled"] is True
    r = client.post("/api/v1/auth/login",
                    json={"email": email, "password": "Password123!"})
    assert r.status_code == 401
    assert r.json()["detail"]["code"] == "totp_required"
    r = client.post("/api/v1/auth/login", json={
        "email": email, "password": "Password123!",
        "totp_code": totp.current_code(secret)})
    assert r.status_code == 200, r.text
    r = client.post("/api/v1/auth/2fa/disable", headers=auth(token),
                    json={"code": totp.current_code(secret)})
    assert r.status_code == 200 and r.json()["enabled"] is False
    assert client.post("/api/v1/auth/login", json={
        "email": email, "password": "Password123!"}).status_code == 200


def test_seed_admin_idempotent():
    from app.seed import seed
    seed()
    seed()
    r = client.post("/api/v1/auth/login", json={
        "email": "admin@chiyasathi.local", "password": "Admin1234!"})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["role"] == "platform_administrator"
    token = r.json()["access_token"]
    assert client.get("/api/v1/admin/stats", headers=auth(token)).status_code == 200
