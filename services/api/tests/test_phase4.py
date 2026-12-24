"""Phase-4 backend tests: disease library, manure tool, sensor alerts,
seasonal calendar, admin role change, search filter, quiet hours."""
import os
import tempfile
import uuid
from datetime import datetime, timedelta, timezone

_tmp = tempfile.mkdtemp(prefix="chiya-test4-")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_tmp}/test4.db")
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-0123456789")
os.environ.setdefault("UPLOAD_DIR", f"{_tmp}/uploads")
os.environ["ALLOW_PRIVILEGED_REGISTRATION"] = "true"

from fastapi.testclient import TestClient  # noqa: E402

from app.config import settings  # noqa: E402
from app.main import app, in_quiet_hours  # noqa: E402
from types import SimpleNamespace  # noqa: E402

settings.auth_rate_limit_per_minute = 1000
client = TestClient(app)


def register(role="farmer"):
    email = f"p4-{uuid.uuid4().hex[:10]}@example.local"
    r = client.post("/api/v1/auth/register", json={
        "email": email, "password": "Password123!", "first_name": "Phase",
        "last_name": "Four", "district": "Ilam", "language": "en", "role": role})
    assert r.status_code == 201, r.text
    return r.json()


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_disease_library_and_manure_and_calendar():
    body = register()
    token = body["access_token"]
    r = client.get("/api/v1/disease-library", headers=auth(token))
    assert r.status_code == 200
    diseases = r.json()["diseases"]
    assert [d["id"] for d in diseases] == [
        "algal_spot", "brown_blight", "gray_blight", "healthy",
        "helopeltis", "red_spot"]
    for d in diseases:
        assert d["name"]["en"] and d["name"]["ne"] and d["name"]["hi"]
        assert d["signs"] and d["prevention"] and d["when_to_seek_expert"]
        assert "no pesticide dosage" in d["source_note"]
    one = client.get("/api/v1/disease-library/brown_blight",
                     headers=auth(token)).json()
    assert one["id"] == "brown_blight"
    assert client.get("/api/v1/disease-library/nope",
                      headers=auth(token)).status_code == 404
    assert client.get("/api/v1/disease-library").status_code == 401

    r = client.post("/api/v1/tools/manure-calculate", headers=auth(token),
                    json={"area_ropani": 4, "rate_kg_per_ropani": 250,
                          "bags_kg": 50})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["total_kg"] == 1000 and out["bags_needed"] == 20
    assert out["message_key"] == "tools.manure_disclaimer"
    r = client.post("/api/v1/tools/manure-calculate", headers=auth(token),
                    json={"area_ropani": 2.5, "rate_kg_per_ropani": 100})
    assert r.json()["total_kg"] == 250 and r.json()["bags_needed"] is None
    assert client.post("/api/v1/tools/manure-calculate", headers=auth(token),
                       json={"area_ropani": 0,
                             "rate_kg_per_ropani": 100}).status_code == 422

    for month in range(1, 13):
        cal = client.get(f"/api/v1/calendar/seasonal?month={month}",
                         headers=auth(token)).json()
        assert cal["month"] == month and cal["tasks"]
        assert cal["title"]["en"] and cal["title"]["ne"] and cal["title"]["hi"]
        assert "verify" in cal["note"]
    assert client.get("/api/v1/calendar/seasonal?month=13",
                      headers=auth(token)).status_code == 422


def test_sensor_alerts_dedupe_and_simulated_label():
    body = register()
    token = body["access_token"]
    farm = client.post("/api/v1/farms", headers=auth(token),
                       json={"name": "Alert Farm", "district": "Ilam"}).json()
    plot = client.post(f"/api/v1/farms/{farm['id']}/plots", headers=auth(token),
                       json={"name": "Plot A", "crop": "tea"}).json()
    device = client.post("/api/v1/devices", headers=auth(token), json={
        "plot_id": plot["id"], "name": "Sim node", "is_simulated": True}).json()
    headers = {"X-Device-Id": device["id"],
               "X-Device-Secret": device["device_secret"]}
    r = client.post("/api/v1/iot/telemetry", headers=headers, json={
        "sequence": 1, "readings": [
            {"metric": "soil_moisture", "value": 12, "unit": "%"},
            {"metric": "humidity", "value": 95, "unit": "%"},
            {"metric": "soil_ph", "value": 6.2, "unit": "pH"},
            {"metric": "air_temperature", "value": 24, "unit": "C"},
        ]})
    assert r.status_code in (200, 201), r.text

    r = client.post(f"/api/v1/farms/{farm['id']}/alerts/check",
                    headers=auth(token))
    assert r.status_code == 200, r.text
    out = r.json()
    types = {a["alert_type"] for a in out["alerts"]}
    assert types == {"soil_moisture_low", "humidity_fungal_risk",
                     "soil_ph_out_of_range"}
    assert all(a["is_simulated"] is True for a in out["alerts"])
    assert out["notifications_created"] == 3
    notes = client.get("/api/v1/notifications", headers=auth(token)).json()
    alert_notes = [n for n in notes if n["title_key"] == "sensor.alert_title"]
    assert len(alert_notes) == 3
    assert all(n["params"]["is_simulated"] is True for n in alert_notes)

    # Second check same day: alerts still reported, no duplicate notifications.
    out2 = client.post(f"/api/v1/farms/{farm['id']}/alerts/check",
                       headers=auth(token)).json()
    assert len(out2["alerts"]) == 3 and out2["notifications_created"] == 0
    assert all(a["deduped"] for a in out2["alerts"])

    other = register()
    assert client.post(f"/api/v1/farms/{farm['id']}/alerts/check",
                       headers=auth(other["access_token"])).status_code == 403


def test_admin_role_change_and_search_filter():
    admin = register("platform_administrator")
    farmer = register()
    atok = admin["access_token"]
    uid = farmer["user"]["id"]
    r = client.patch(f"/api/v1/admin/users/{uid}/role", headers=auth(atok),
                     json={"role": "agricultural_expert"})
    assert r.status_code == 200 and r.json()["role"] == "agricultural_expert"
    # Cannot demote self.
    r = client.patch(f"/api/v1/admin/users/{admin['user']['id']}/role",
                     headers=auth(atok), json={"role": "farmer"})
    assert r.status_code == 409
    # Non-admin forbidden; unknown user 404; invalid role 422.
    assert client.patch(f"/api/v1/admin/users/{uid}/role",
                        headers=auth(farmer["access_token"]),
                        json={"role": "farmer"}).status_code == 403
    assert client.patch("/api/v1/admin/users/nope/role", headers=auth(atok),
                        json={"role": "farmer"}).status_code == 404
    assert client.patch(f"/api/v1/admin/users/{uid}/role", headers=auth(atok),
                        json={"role": "king"}).status_code == 422
    audit_rows = client.get("/api/v1/admin/audit", headers=auth(atok)).json()
    assert any(a["action"] == "admin.user_role_update" for a in audit_rows)

    token = farmer["access_token"]
    farm = client.post("/api/v1/farms", headers=auth(token),
                       json={"name": "Searchable Tea Farm",
                             "district": "Ilam"}).json()
    client.post("/api/v1/tasks", headers=auth(token),
                json={"title": "Searchable pruning", "farm_id": farm["id"]})
    allr = client.get("/api/v1/search?q=Searchable", headers=auth(token)).json()
    assert len(allr["farms"]) == 1 and len(allr["tasks"]) == 1
    only = client.get("/api/v1/search?q=Searchable&type=tasks",
                      headers=auth(token)).json()
    assert only["type"] == "tasks" and len(only["tasks"]) == 1
    assert only["farms"] == [] and only["plots"] == []
    assert client.get("/api/v1/search?q=x&type=bogus",
                      headers=auth(token)).status_code == 422


def test_quiet_hours_helper_and_test_notification():
    # Helper logic with fixed times (wrap-midnight window).
    user = SimpleNamespace(preferences={
        "quiet_hours": {"start": "22:00", "end": "07:00"}})
    assert in_quiet_hours(user, datetime(2026, 12, 23, 23, 30)) is True
    assert in_quiet_hours(user, datetime(2026, 12, 23, 6, 59)) is True
    assert in_quiet_hours(user, datetime(2026, 12, 23, 12, 0)) is False
    assert in_quiet_hours(SimpleNamespace(preferences={}),
                          datetime(2026, 12, 23, 23, 30)) is False

    body = register()
    token = body["access_token"]
    r = client.post("/api/v1/notifications/test", headers=auth(token))
    assert r.status_code == 200 and r.json()["created"] is True

    # Quiet hours covering the whole day (start 00:00, end 23:59 in UTC pref).
    now_utc = datetime.now(timezone.utc)
    start = (now_utc - timedelta(hours=1)).strftime("%H:%M")
    end = (now_utc + timedelta(hours=1)).strftime("%H:%M")
    r = client.patch("/api/v1/auth/me", headers=auth(token), json={
        "preferences": {"quiet_hours": {"start": start, "end": end},
                        "timezone": "UTC"}})
    assert r.status_code == 200, r.text
    r = client.post("/api/v1/notifications/test", headers=auth(token))
    assert r.status_code == 200
    assert r.json()["created"] is False
    assert r.json()["suppressed_quiet_hours"] is True
    assert r.json()["notification"] is None
