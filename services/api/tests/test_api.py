"""Backend API tests — temp SQLite, no production/dev data touched."""
import os
import tempfile
from datetime import datetime, timezone

# Must be set before importing the app (config reads env at import time).
_tmp = tempfile.mkdtemp(prefix="chiya-test-")
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["JWT_SECRET"] = "test-secret-not-for-production-0123456789"
os.environ["UPLOAD_DIR"] = f"{_tmp}/uploads"
os.environ["ALLOW_PRIVILEGED_REGISTRATION"] = "true"  # test admin creation only
os.environ.pop("WEATHER_API_KEY", None)

import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

_counter = {"n": 0}


def register(role="farmer", password="Password123!"):
    _counter["n"] += 1
    email = f"farmer{_counter['n']}@example.local"
    r = client.post("/api/v1/auth/register", json={
        "email": email, "password": password, "first_name": "Test",
        "last_name": "Farmer", "district": "Ilam", "language": "en", "role": role})
    assert r.status_code == 201, r.text
    data = r.json()
    return email, data["access_token"], data["user"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def make_farm_plot(token):
    r = client.post("/api/v1/farms", headers=auth(token), json={
        "name": "Ilam Tea Farm", "location": "Ilam", "district": "Ilam",
        "area_ha": 2.5, "latitude": 26.9, "longitude": 87.9})
    assert r.status_code == 201, r.text
    farm = r.json()
    r = client.post(f"/api/v1/farms/{farm['id']}/plots", headers=auth(token),
                    json={"name": "Plot A", "area_ha": 1.2, "crop": "tea",
                          "elevation_m": 1200, "slope_deg": 8})
    assert r.status_code == 201, r.text
    return farm, r.json()


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
    assert r.headers["x-content-type-options"] == "nosniff"


def test_register_login_me_refresh_and_settings():
    email, token, user = register()
    assert user["role"] == "farmer"
    r = client.post("/api/v1/auth/login",
                    json={"email": email, "password": "Password123!"})
    assert r.status_code == 200
    refresh = r.json()["refresh_token"]
    r = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh})
    assert r.status_code == 200 and r.json()["access_token"]
    r = client.get("/api/v1/auth/me", headers=auth(token))
    assert r.status_code == 200 and r.json()["email"] == email
    # Settings module: language + preferences + onboarding persist server-side
    r = client.patch("/api/v1/auth/me", headers=auth(token), json={
        "language": "ne", "onboarding_completed": True,
        "preferences": {"theme": "dark", "timezone": "Asia/Kathmandu"}})
    assert r.status_code == 200
    assert r.json()["language"] == "ne"
    assert r.json()["preferences"]["theme"] == "dark"
    assert r.json()["onboarding_completed"] is True
    # Wrong password rejected; duplicate email rejected
    assert client.post("/api/v1/auth/login",
                       json={"email": email, "password": "wrong-password"}).status_code == 401
    assert client.post("/api/v1/auth/register", json={
        "email": email, "password": "Password123!", "first_name": "A",
        "last_name": "B"}).status_code == 409
    # Change password
    r = client.post("/api/v1/auth/change-password", headers=auth(token), json={
        "current_password": "Password123!", "new_password": "NewPassword456!"})
    assert r.status_code == 200
    assert client.post("/api/v1/auth/login",
                       json={"email": email, "password": "NewPassword456!"}).status_code == 200


def test_farm_plot_task_crud_and_ownership_isolation():
    _, token_a, _ = register()
    _, token_b, _ = register()
    farm, plot = make_farm_plot(token_a)
    # Owner can read; other farmer cannot (ID tampering protection)
    assert client.get(f"/api/v1/farms/{farm['id']}", headers=auth(token_a)).status_code == 200
    assert client.get(f"/api/v1/farms/{farm['id']}", headers=auth(token_b)).status_code == 403
    assert client.get(f"/api/v1/plots/{plot['id']}", headers=auth(token_b)).status_code == 403
    assert client.get("/api/v1/farms", headers=auth(token_b)).json() == []
    # Update + task lifecycle
    r = client.patch(f"/api/v1/farms/{farm['id']}", headers=auth(token_a),
                     json={"name": "Ilam Tea Farm Updated"})
    assert r.json()["name"] == "Ilam Tea Farm Updated"
    r = client.post("/api/v1/tasks", headers=auth(token_a), json={
        "title": "Inspect leaves", "farm_id": farm["id"], "plot_id": plot["id"],
        "priority": "high"})
    assert r.status_code == 201
    task = r.json()
    r = client.patch(f"/api/v1/tasks/{task['id']}", headers=auth(token_a),
                     json={"status": "completed"})
    assert r.json()["status"] == "completed"
    assert client.patch(f"/api/v1/tasks/{task['id']}", headers=auth(token_b),
                        json={"status": "pending"}).status_code == 403
    assert client.delete(f"/api/v1/tasks/{task['id']}", headers=auth(token_a)).status_code == 200
    # Unauthenticated rejected
    assert client.get("/api/v1/farms").status_code == 401


def test_soil_assess_and_compare():
    _, token, _ = register()
    farm, plot = make_farm_plot(token)
    r = client.post("/api/v1/soil-samples", headers=auth(token), json={
        "plot_id": plot["id"], "source": "laboratory", "ph": 5.0,
        "organic_matter_pct": 3.5, "texture": "clay_loam", "depth_cm": 120,
        "drainage": "well_drained", "elevation_m": 1200, "slope_deg": 8,
        "annual_rainfall_mm": 1800, "mean_temp_c": 20})
    assert r.status_code == 201, r.text
    sample = r.json()
    r = client.post(f"/api/v1/soil-samples/{sample['id']}/assess",
                    headers=auth(token), json={"crop": "tea"})
    assert r.status_code == 200, r.text
    result = r.json()
    assert result["classification"] in ("suitable", "conditionally_suitable")
    assert result["score"] is not None and result["confidence"] > 0.5
    assert result["parameter_scores"]["soil_ph"]["score"] == 100
    assert result["sources"], "sources must be recorded"
    # Compare: coffee + cardamom scored (cardamom verified Phase 3, sourced thresholds)
    r = client.post("/api/v1/suitability/compare", headers=auth(token), json={
        "soil_sample_id": sample["id"], "crops": ["tea", "coffee", "cardamom"]})
    assert r.status_code == 200
    by_crop = {x["crop"]: x for x in r.json()["results"]}
    assert by_crop["cardamom"]["profile_status"] == "verified"
    assert by_crop["cardamom"]["sources"]
    # Sparse sample -> insufficient data, never a guessed classification
    r = client.post("/api/v1/soil-samples", headers=auth(token),
                    json={"plot_id": plot["id"], "ph": 5.0})
    sparse = r.json()
    r = client.post(f"/api/v1/soil-samples/{sparse['id']}/assess",
                    headers=auth(token), json={"crop": "tea"})
    assert r.json()["classification"] == "insufficient_data"
    assert r.json()["missing"]


def test_device_telemetry_dedup_dashboard_simulated():
    _, token, _ = register()
    farm, plot = make_farm_plot(token)
    r = client.post("/api/v1/devices", headers=auth(token), json={
        "plot_id": plot["id"], "name": "Simulated ESP32", "is_simulated": True})
    assert r.status_code == 201, r.text
    device = r.json()
    assert device["device_secret"] and device["is_simulated"] is True
    headers = {"X-Device-Id": device["id"], "X-Device-Secret": device["device_secret"]}
    payload = {"sequence": 1, "recorded_at": datetime.now(timezone.utc).isoformat(),
               "readings": [
                   {"metric": "soil_moisture", "value": 32.5, "unit": "%"},
                   {"metric": "soil_ph", "value": 5.1, "unit": "pH"},
                   {"metric": "bogus_metric", "value": 1, "unit": "%"},
                   {"metric": "humidity", "value": 140, "unit": "%"},
               ]}
    r = client.post("/api/v1/iot/telemetry", headers=headers, json=payload)
    assert r.status_code == 200, r.text
    assert r.json()["accepted"] == 2 and len(r.json()["rejected"]) == 2
    assert r.json()["is_simulated"] is True
    # Duplicate sequence is deduplicated, not double-stored
    r = client.post("/api/v1/iot/telemetry", headers=headers, json=payload)
    assert r.json()["accepted"] == 0 and r.json()["duplicates"] == 2
    # Wrong secret rejected
    bad = {"X-Device-Id": device["id"], "X-Device-Secret": "wrong"}
    assert client.post("/api/v1/iot/telemetry", headers=bad, json=payload).status_code == 401
    # Dashboard labels simulated + freshness + units/timestamps
    r = client.get(f"/api/v1/farms/{farm['id']}/sensor-dashboard", headers=auth(token))
    assert r.status_code == 200
    dev = r.json()["devices"][0]
    assert dev["is_simulated"] is True and dev["freshness"] == "live"
    metrics = {x["metric"]: x for x in dev["readings"]}
    assert metrics["soil_moisture"]["value"] == 32.5
    assert metrics["soil_moisture"]["unit"] == "%"
    assert metrics["soil_moisture"]["is_simulated"] is True
    # Revoke kills the secret
    assert client.post(f"/api/v1/devices/{device['id']}/revoke",
                       headers=auth(token)).status_code == 200
    payload["sequence"] = 2
    assert client.post("/api/v1/iot/telemetry", headers=headers, json=payload).status_code == 401


def test_diagnosis_upload_pending_no_fake_prediction():
    _, token, _ = register()
    farm, plot = make_farm_plot(token)
    # Minimal JPEG bytes; content-type validation is what the API checks.
    r = client.post("/api/v1/diagnoses", headers=auth(token),
                    files={"image": ("leaf.jpg", b"\xff\xd8\xff\xe0fake-jpeg", "image/jpeg")},
                    data={"plot_id": plot["id"]})
    assert r.status_code == 201, r.text
    diag = r.json()
    assert diag["status"] == "pending_model"
    assert diag["predicted_label"] is None and diag["confidence"] is None
    assert diag["message_key"] == "scan.pending_model"
    # Non-image rejected
    r = client.post("/api/v1/diagnoses", headers=auth(token),
                    files={"image": ("x.txt", b"hello", "text/plain")})
    assert r.status_code == 415
    r = client.get("/api/v1/diagnoses", headers=auth(token))
    assert len(r.json()) == 1


def test_i18n_admin_guard_and_translation_override():
    _, farmer_token, _ = register()
    r = client.get("/api/v1/i18n/ne")
    assert r.status_code == 200
    assert r.json()["translations"]["dashboard.welcome"] == "नमस्ते"
    assert r.json()["key_count"] >= 100
    assert client.get("/api/v1/i18n/fr").status_code == 404
    # Farmer cannot write translations or list admin users
    assert client.put("/api/v1/admin/translations/ne/dashboard.welcome",
                      headers=auth(farmer_token),
                      json={"value": "नमस्ते साथी"}).status_code == 403
    assert client.get("/api/v1/admin/users", headers=auth(farmer_token)).status_code == 403
    # Platform admin (test-only privileged registration) can, with versioning
    _, admin_token, admin = register(role="platform_administrator")
    assert admin["role"] == "platform_administrator"
    r = client.put("/api/v1/admin/translations/ne/dashboard.welcome",
                   headers=auth(admin_token), json={"value": "नमस्ते साथी"})
    assert r.status_code == 200 and r.json()["version"] >= 1
    r = client.get("/api/v1/i18n/ne")
    assert r.json()["translations"]["dashboard.welcome"] == "नमस्ते साथी"
    assert client.get("/api/v1/admin/users", headers=auth(admin_token)).status_code == 200
    r = client.get("/api/v1/admin/audit", headers=auth(admin_token))
    assert any(a["action"] == "translation.update" for a in r.json())


def test_weather_not_configured_never_fake():
    _, token, _ = register()
    r = client.get("/api/v1/weather?latitude=26.9&longitude=87.9", headers=auth(token))
    assert r.status_code == 200
    assert r.json()["status"] == "not_configured"
    assert r.json()["message_key"] == "weather.not_configured"
    assert "temperature_c" not in r.json()


def test_search_activity_export_recommendations_community():
    _, token, _ = register()
    farm, plot = make_farm_plot(token)
    client.post("/api/v1/tasks", headers=auth(token),
                json={"title": "Prune tea bushes", "farm_id": farm["id"]})
    r = client.get("/api/v1/search?q=Ilam", headers=auth(token))
    assert r.status_code == 200 and len(r.json()["farms"]) == 1
    r = client.get("/api/v1/search?q=Prune", headers=auth(token))
    assert len(r.json()["tasks"]) == 1
    r = client.get("/api/v1/activity", headers=auth(token))
    actions = {a["action"] for a in r.json()}
    assert "farm_created" in actions and "task_created" in actions
    r = client.get("/api/v1/export/my-data", headers=auth(token))
    assert r.status_code == 200 and r.json()["farms"][0]["id"] == farm["id"]
    r = client.get("/api/v1/export/farms.csv", headers=auth(token))
    assert r.status_code == 200 and "Ilam Tea Farm" in r.text
    # Recommendations explain themselves (no soil sample / no device yet)
    r = client.get(f"/api/v1/farms/{farm['id']}/recommendations", headers=auth(token))
    codes = {x["code"] for x in r.json()["recommendations"]}
    assert "add_soil_sample" in codes and "connect_device" in codes
    for rec in r.json()["recommendations"]:
        assert rec["observation"] and rec["why"] and rec["next_step"]
    # Community / marketplace / expert / notifications smoke
    assert client.post("/api/v1/community", headers=auth(token),
                       json={"body": "Brown spots after rain?"}).status_code == 201
    assert len(client.get("/api/v1/community", headers=auth(token)).json()) >= 1
    assert client.post("/api/v1/products", headers=auth(token), json={
        "name": "Organic Compost", "category": "organic", "price": 850,
        "currency": "NPR", "unit": "bag"}).status_code == 201
    assert client.post("/api/v1/expert-requests", headers=auth(token), json={
        "topic": "disease", "message": "Leaves turning brown", "farm_id": farm["id"]}
    ).status_code == 201
    assert client.get("/api/v1/notifications", headers=auth(token)).status_code == 200


def test_account_deletion():
    email, token, _ = register()
    make_farm_plot(token)
    assert client.delete("/api/v1/auth/me", headers=auth(token)).status_code == 200
    assert client.get("/api/v1/auth/me", headers=auth(token)).status_code == 401
    assert client.post("/api/v1/auth/login", json={
        "email": email, "password": "Password123!"}).status_code == 401
