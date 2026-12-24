"""Phase-6 backend tests: image uploads + serving, audit CSV export,
widened search, weather forecast, recommendations v2."""
import base64
import os
import tempfile
import uuid

_tmp = tempfile.mkdtemp(prefix="chiya-test6-")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_tmp}/test.db")
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-0123456789")
os.environ.setdefault("UPLOAD_DIR", f"{_tmp}/uploads")
os.environ["ALLOW_PRIVILEGED_REGISTRATION"] = "true"

from fastapi.testclient import TestClient  # noqa: E402

from app import main as main_module  # noqa: E402
from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402

settings.auth_rate_limit_per_minute = 1000
client = TestClient(app)

PNG_1PX = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=")


def register(role="farmer"):
    email = f"p6-{uuid.uuid4().hex[:10]}@example.local"
    r = client.post("/api/v1/auth/register", json={
        "email": email, "password": "Password123!", "first_name": "Phase",
        "last_name": "Six", "district": "Ilam", "language": "en", "role": role})
    assert r.status_code == 201, r.text
    return r.json()["access_token"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def png_file(name="img.png"):
    return {"image": (name, PNG_1PX, "image/png")}


def test_avatar_upload_serve_and_validation():
    token = register()
    r = client.post("/api/v1/auth/me/avatar", headers=auth(token), files=png_file())
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["avatar_url"].startswith("/api/v1/uploads/avatar-")
    assert body["preferences"]["avatar_path"].endswith(".png")

    me = client.get("/api/v1/auth/me", headers=auth(token)).json()
    assert me["avatar_url"] == body["avatar_url"]

    served = client.get(body["avatar_url"])
    assert served.status_code == 200
    assert served.headers["content-type"].startswith("image/png")
    assert served.content == PNG_1PX
    # Root alias also works.
    assert client.get(body["avatar_url"].replace("/api/v1", "")).status_code == 200

    # Traversal / non-image names are rejected, never served.
    for bad in ("..%2F..%2Fapp%2Fmain.py", "evil.py", "..png", "nope.png"):
        assert client.get(f"/api/v1/uploads/{bad}").status_code == 404, bad

    # Wrong type and spoofed content rejected; oversize rejected.
    assert client.post("/api/v1/auth/me/avatar", headers=auth(token),
                       files={"image": ("x.txt", b"hello", "text/plain")}
                       ).status_code == 415
    assert client.post("/api/v1/auth/me/avatar", headers=auth(token),
                       files={"image": ("x.png", b"not a png", "image/png")}
                       ).status_code == 415
    big = PNG_1PX + b"\x00" * (2 * 1024 * 1024)
    assert client.post("/api/v1/auth/me/avatar", headers=auth(token),
                       files={"image": ("x.png", big, "image/png")}
                       ).status_code == 413
    assert client.post("/api/v1/auth/me/avatar", files=png_file()).status_code == 401


def test_post_and_product_image_owner_only():
    token = register()
    other = register()
    post = client.post("/api/v1/community", headers=auth(token),
                       json={"title": "Tea", "body": "My plot today"}).json()
    assert client.post(f"/api/v1/community/posts/{post['id']}/image",
                       headers=auth(other), files=png_file()).status_code == 403
    r = client.post(f"/api/v1/community/posts/{post['id']}/image",
                    headers=auth(token), files=png_file())
    assert r.status_code == 200, r.text
    assert r.json()["image_path"].startswith("post-")
    assert r.json()["image_url"].endswith(r.json()["image_path"])

    product = client.post("/api/v1/products", headers=auth(token), json={
        "name": "Ilam orthodox tea 250g", "category": "tea", "price": 850}).json()
    assert product["image_path"] is None
    assert client.post(f"/api/v1/products/{product['id']}/image",
                       headers=auth(other), files=png_file()).status_code == 403
    r = client.post(f"/api/v1/products/{product['id']}/image",
                    headers=auth(token), files=png_file())
    assert r.status_code == 200, r.text
    assert r.json()["image_path"].startswith("product-")
    listed = client.get("/api/v1/products", headers=auth(token)).json()
    assert any(p["image_path"] == r.json()["image_path"] for p in listed)
    assert client.post("/api/v1/products/nope/image", headers=auth(token),
                       files=png_file()).status_code == 404


def test_admin_audit_export_csv():
    farmer = register()
    admin = register(role="platform_administrator")
    assert client.get("/api/v1/admin/audit/export.csv",
                      headers=auth(farmer)).status_code == 403
    r = client.get("/api/v1/admin/audit/export.csv", headers=auth(admin))
    assert r.status_code == 200, r.text
    assert r.headers["content-type"].startswith("text/csv")
    assert "attachment" in r.headers["content-disposition"]
    lines = r.text.strip().splitlines()
    assert lines[0] == "id,actor_id,action,entity_type,entity_id,details,created_at"
    assert any("auth.register" in line for line in lines[1:])


def test_search_widened_groups_and_filters():
    token = register()
    client.post("/api/v1/products", headers=auth(token), json={
        "name": "Blight-safe pruning shears", "category": "tools", "price": 1200})

    out = client.get("/api/v1/search?q=blight", headers=auth(token)).json()
    disease_ids = {d["id"] for d in out["diseases"]}
    assert {"brown_blight", "gray_blight"} <= disease_ids
    assert any("shears" in p["name"] for p in out["products"])

    out = client.get("/api/v1/search?q=soil&type=lessons",
                     headers=auth(token)).json()
    assert out["type"] == "lessons" and out["lessons"]
    assert out["farms"] == [] and out["diseases"] == [] and out["products"] == []

    out = client.get("/api/v1/search?q=shears&type=products",
                     headers=auth(token)).json()
    assert len(out["products"]) == 1 and out["lessons"] == []
    assert client.get("/api/v1/search?q=x&type=bogus",
                      headers=auth(token)).status_code == 422


def test_weather_forecast_not_configured_and_mocked(monkeypatch):
    token = register()
    old_key = settings.weather_api_key
    settings.weather_api_key = None
    try:
        r = client.get("/api/v1/weather/forecast?lat=26.9&lon=87.9",
                       headers=auth(token))
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "not_configured"
        assert r.json()["forecast"] == [] and r.json()["daily"] == []
        assert client.get("/api/v1/weather/forecast",
                          headers=auth(token)).status_code == 422

        class FakeResp:
            def raise_for_status(self):
                pass

            def json(self):
                return {"city": {"name": "Ilam"}, "list": [
                    {"dt": 1798000000, "dt_txt": "2026-12-23 09:00:00",
                     "main": {"temp": 18.0, "feels_like": 17.5,
                              "humidity": 70, "pressure": 1015},
                     "wind": {"speed": 2.0}, "rain": {"3h": 1.2}, "pop": 0.6,
                     "weather": [{"main": "Rain", "description": "light rain"}]},
                    {"dt": 1798010800, "dt_txt": "2026-12-23 12:00:00",
                     "main": {"temp": 22.0, "feels_like": 22.0,
                              "humidity": 60, "pressure": 1014},
                     "wind": {"speed": 3.0}, "pop": 0.2,
                     "weather": [{"main": "Clouds", "description": "scattered"}]},
                ]}

        seen = {}

        def fake_get(url, params=None, timeout=None):
            seen["url"] = url
            seen["params"] = params
            return FakeResp()

        monkeypatch.setattr(main_module.httpx, "get", fake_get)
        settings.weather_api_key = "test-key"
        r = client.get("/api/v1/weather/forecast?lat=26.9&lon=87.9",
                       headers=auth(token))
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["status"] == "ok" and body["place"] == "Ilam"
        assert seen["url"].endswith("/data/2.5/forecast")
        assert len(body["forecast"]) == 2
        assert body["forecast"][0]["rain_mm_3h"] == 1.2
        assert body["daily"] == [{"date": "2026-12-23", "temp_min_c": 18.0,
                                  "temp_max_c": 22.0, "rain_mm": 1.2,
                                  "max_precipitation_probability": 0.6}]
    finally:
        settings.weather_api_key = old_key


def test_recommendations_v2_alerts_seasonal_tasks():
    token = register()
    farm = client.post("/api/v1/farms", headers=auth(token),
                       json={"name": "Rec Farm", "district": "Ilam"}).json()
    plot = client.post(f"/api/v1/farms/{farm['id']}/plots", headers=auth(token),
                       json={"name": "Plot A", "crop": "tea"}).json()
    client.post("/api/v1/tasks", headers=auth(token), json={
        "title": "Inspect leaves", "farm_id": farm["id"],
        "due_at": "2020-01-01T00:00:00Z"})
    device = client.post("/api/v1/devices", headers=auth(token), json={
        "plot_id": plot["id"], "name": "Sim node", "is_simulated": True}).json()
    headers = {"X-Device-Id": device["id"],
               "X-Device-Secret": device["device_secret"]}
    r = client.post("/api/v1/iot/telemetry", headers=headers, json={
        "sequence": 1, "readings": [
            {"metric": "soil_moisture", "value": 12, "unit": "%"},
            {"metric": "humidity", "value": 95, "unit": "%"},
        ]})
    assert r.status_code in (200, 201), r.text

    out = client.get(f"/api/v1/farms/{farm['id']}/recommendations",
                     headers=auth(token)).json()
    assert out["farm_id"] == farm["id"] and "generated_at_utc" in out
    recs = out["recommendations"]
    codes = [r["code"] for r in recs]
    assert "sensor_alert_soil_moisture_low" in codes
    assert "sensor_alert_humidity_fungal_risk" in codes
    assert "pending_tasks" in codes
    assert any(c.startswith("seasonal_month_") for c in codes)
    # Shape preserved + every rec has reason and priority, high first.
    assert all(r["reason"] and r["priority"] in ("high", "medium", "low")
               for r in recs)
    assert all("observation" in r and "next_step" in r for r in recs)
    rank = {"high": 0, "medium": 1, "low": 2}
    assert [rank[r["priority"]] for r in recs] == sorted(rank[r["priority"]] for r in recs)
    pending = next(r for r in recs if r["code"] == "pending_tasks")
    assert pending["priority"] == "high"  # overdue
    assert pending["data_used"][0]["pending_count"] == 1
    assert pending["data_used"][0]["overdue_count"] == 1
    alert = next(r for r in recs if r["code"] == "sensor_alert_soil_moisture_low")
    assert alert["data_used"][0]["is_simulated"] is True
    seasonal = next(r for r in recs if r["code"].startswith("seasonal_month_"))
    assert seasonal["priority"] == "low" and seasonal["data_used"][0]["tasks"]
