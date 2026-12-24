"""Phase-7 backend tests: recurring tasks, ICS export, backup restore,
sensor calibration, expert queue/assign, verified-diagnosis CSV export."""
import io
import json
import os
import tempfile
import uuid

_tmp = tempfile.mkdtemp(prefix="chiya-test7-")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_tmp}/test7.db")
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-0123456789")
os.environ.setdefault("UPLOAD_DIR", f"{_tmp}/uploads")
os.environ["ALLOW_PRIVILEGED_REGISTRATION"] = "true"

from fastapi.testclient import TestClient  # noqa: E402

from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402

settings.auth_rate_limit_per_minute = 1000
client = TestClient(app)


def register(role="farmer"):
    email = f"p7-{uuid.uuid4().hex[:10]}@example.local"
    r = client.post("/api/v1/auth/register", json={
        "email": email, "password": "Password123!", "first_name": "Phase",
        "last_name": "Seven", "district": "Ilam", "language": "en",
        "role": role})
    assert r.status_code == 201, r.text
    body = r.json()
    return body["access_token"], body["user"]["id"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def make_farm_plot(token):
    farm = client.post("/api/v1/farms", headers=auth(token), json={
        "name": f"Farm {uuid.uuid4().hex[:6]}", "district": "Ilam"}).json()
    plot = client.post(f"/api/v1/farms/{farm['id']}/plots",
                       headers=auth(token),
                       json={"name": "Plot A", "crop": "tea"}).json()
    return farm, plot


def test_recurring_tasks_and_ics_export():
    token, _ = register()
    other, _ = register()
    farm, plot = make_farm_plot(token)
    task = client.post("/api/v1/tasks", headers=auth(token), json={
        "title": "Inspect leaves, check; drains", "farm_id": farm["id"],
        "plot_id": plot["id"], "due_at": "2027-01-05T09:00:00Z",
        "priority": "high"}).json()
    # No due date: excluded from ICS, still repeatable.
    client.post("/api/v1/tasks", headers=auth(token),
                json={"title": "Someday task"})

    r = client.post(f"/api/v1/tasks/{task['id']}/repeat", headers=auth(token),
                    json={"interval_days": 7, "occurrences": 3})
    assert r.status_code == 201, r.text
    assert r.json()["created"] == 3
    assert len(r.json()["created_ids"]) == 3

    tasks = client.get("/api/v1/tasks?limit=50", headers=auth(token)).json()
    dues = sorted(t["due_at"].replace("Z", "") for t in tasks if t["due_at"])
    assert dues == ["2027-01-05T09:00:00", "2027-01-12T09:00:00",
                    "2027-01-19T09:00:00", "2027-01-26T09:00:00"]
    copies = [t for t in tasks if t["id"] in r.json()["created_ids"]]
    assert all(t["status"] == "pending" and t["priority"] == "high"
               and t["farm_id"] == farm["id"] for t in copies)

    # Validation + ownership.
    assert client.post(f"/api/v1/tasks/{task['id']}/repeat",
                       headers=auth(token),
                       json={"interval_days": 7, "occurrences": 53}
                       ).status_code == 422
    assert client.post(f"/api/v1/tasks/{task['id']}/repeat",
                       headers=auth(other),
                       json={"interval_days": 7, "occurrences": 1}
                       ).status_code == 403
    assert client.post("/api/v1/tasks/nope/repeat", headers=auth(token),
                       json={"interval_days": 7, "occurrences": 1}
                       ).status_code == 404

    r = client.get("/api/v1/export/tasks.ics", headers=auth(token))
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/calendar")
    assert "chiya-sathi-tasks.ics" in r.headers["content-disposition"]
    body = r.text
    assert body.startswith("BEGIN:VCALENDAR\r\n")
    assert body.rstrip().endswith("END:VCALENDAR")
    assert body.count("BEGIN:VEVENT") == 4
    assert "DTSTART:20270105T090000Z" in body
    assert "DTSTART:20270126T090000Z" in body
    # RFC 5545 escaping of comma/semicolon in the summary.
    assert "SUMMARY:Inspect leaves\\, check\\; drains" in body
    assert "Someday task" not in body
    # Other user's calendar is empty of these events.
    assert "Inspect leaves" not in client.get(
        "/api/v1/export/tasks.ics", headers=auth(other)).text
    assert client.get("/api/v1/export/tasks.ics").status_code == 401


def _backup_file(bundle):
    return {"file": ("backup.json", io.BytesIO(json.dumps(bundle).encode()),
                     "application/json")}


def test_backup_restore_idempotent_and_ignores_secrets():
    token, _ = register()
    farm, plot = make_farm_plot(token)
    client.post("/api/v1/tasks", headers=auth(token), json={
        "title": "Prune", "farm_id": farm["id"],
        "due_at": "2027-02-01T09:00:00Z"})
    client.post("/api/v1/finance", headers=auth(token), json={
        "kind": "income", "category": "tea sales", "amount": 15000,
        "date": "2026-12-01", "farm_id": farm["id"]})
    client.post("/api/v1/harvest", headers=auth(token), json={
        "crop": "tea", "quantity_kg": 120.5, "date": "2026-12-02",
        "plot_id": plot["id"]})
    bundle = client.get("/api/v1/export/backup.json",
                        headers=auth(token)).json()
    # Poison the bundle: user/secrets must never be imported.
    bundle["user"] = {"email": "evil@example.local",
                      "password": "Password123!", "role": "platform_administrator"}
    bundle["device_secret"] = "should-never-import"

    # Restore into a fresh account: everything created once.
    token2, user2 = register()
    r = client.post("/api/v1/export/restore", headers=auth(token2),
                    files=_backup_file(bundle))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["created"] == {"farms": 1, "plots": 1, "tasks": 1,
                                "finance": 1, "harvest": 1}, body
    assert body["errors"] == []
    farms = client.get("/api/v1/farms", headers=auth(token2)).json()
    assert [f["name"] for f in farms] == [farm["name"]]
    assert farms[0]["owner_id"] == user2
    me = client.get("/api/v1/auth/me", headers=auth(token2)).json()
    assert me["email"] != "evil@example.local" and me["role"] == "farmer"

    # Re-restore same file: all skipped, no duplicates.
    r = client.post("/api/v1/export/restore", headers=auth(token2),
                    files=_backup_file(bundle))
    body = r.json()
    assert body["created_total"] == 0, body
    assert body["skipped"] == {"farms": 1, "plots": 1, "tasks": 1,
                                "finance": 1, "harvest": 1}, body
    assert len(client.get("/api/v1/tasks", headers=auth(token2)).json()) == 1

    # Bad rows reported, good rows still imported; invalid JSON 422; cap 413.
    messy = {"farms": [{"name": "New Farm"}, {"no_name": True}],
             "finance": [{"kind": "income", "category": "x", "amount": -5,
                          "date": "2026-01-01"}]}
    r = client.post("/api/v1/export/restore", headers=auth(token2),
                    files=_backup_file(messy))
    assert r.json()["created"]["farms"] == 1
    assert len(r.json()["errors"]) == 2
    assert client.post("/api/v1/export/restore", headers=auth(token2),
                       files={"file": ("b.json", io.BytesIO(b"not json"),
                                       "application/json")}
                       ).status_code == 422
    big = io.BytesIO(b"{" + b" " * (5 * 1024 * 1024) + b"}")
    assert client.post("/api/v1/export/restore", headers=auth(token2),
                       files={"file": ("b.json", big, "application/json")}
                       ).status_code == 413
    assert client.post("/api/v1/export/restore",
                       files=_backup_file(bundle)).status_code == 401


def test_sensor_calibration_owner_only_and_offset():
    token, _ = register()
    other, _ = register()
    farm, plot = make_farm_plot(token)
    device = client.post("/api/v1/iot/devices/register", headers=auth(token),
                         json={"plot_id": plot["id"], "name": "ESP32 A",
                               "is_simulated": True}).json()

    r = client.post(f"/api/v1/iot/devices/{device['id']}/calibrations",
                    headers=auth(token), json={
                        "metric": "soil_ph", "reference_value": 4.90,
                        "measured_value": 5.25, "note": "buffer solution",
                        "date": "2026-12-23"})
    assert r.status_code == 201, r.text
    assert r.json()["offset"] == -0.35
    assert r.json()["device_id"] == device["id"]

    rows = client.get(f"/api/v1/iot/devices/{device['id']}/calibrations",
                      headers=auth(token)).json()
    assert len(rows) == 1 and rows[0]["metric"] == "soil_ph"

    assert client.get(f"/api/v1/iot/devices/{device['id']}/calibrations",
                      headers=auth(other)).status_code == 403
    assert client.post(f"/api/v1/iot/devices/{device['id']}/calibrations",
                       headers=auth(other), json={
                           "metric": "soil_ph", "reference_value": 5,
                           "measured_value": 5}).status_code == 403
    assert client.get("/api/v1/iot/devices/nope/calibrations",
                      headers=auth(token)).status_code == 404


def test_expert_queue_and_assign():
    farmer, _ = register()
    expert, expert_id = register(role="agricultural_expert")
    expert2, expert2_id = register(role="agricultural_expert")
    req = client.post("/api/v1/expert-requests", headers=auth(farmer), json={
        "topic": "Brown spots", "message": "Leaves turning brown"}).json()
    assert req["assigned_to"] is None

    # Farmers cannot see the queue or assign.
    assert client.get("/api/v1/expert-requests/queue",
                      headers=auth(farmer)).status_code == 403
    assert client.patch(f"/api/v1/expert-requests/{req['id']}/assign",
                        headers=auth(farmer), json={}).status_code == 403

    queue = client.get("/api/v1/expert-requests/queue",
                       headers=auth(expert)).json()
    assert req["id"] in [q["id"] for q in queue]

    # Assign to self by default; status moves open -> in_progress.
    r = client.patch(f"/api/v1/expert-requests/{req['id']}/assign",
                     headers=auth(expert), json={})
    assert r.status_code == 200, r.text
    assert r.json()["assigned_to"] == expert_id
    assert r.json()["assigned_at"] is not None
    assert r.json()["status"] == "in_progress"

    # No longer in the unassigned queue; list shows assigned_to.
    queue = client.get("/api/v1/expert-requests/queue",
                       headers=auth(expert)).json()
    assert req["id"] not in [q["id"] for q in queue]
    listed = client.get("/api/v1/expert-requests", headers=auth(expert)).json()
    mine = [x for x in listed if x["id"] == req["id"]][0]
    assert mine["assigned_to"] == expert_id

    # Reassign to another expert; assigning a farmer/unknown is 422.
    r = client.patch(f"/api/v1/expert-requests/{req['id']}/assign",
                     headers=auth(expert), json={"expert_id": expert2_id})
    assert r.json()["assigned_to"] == expert2_id
    farmer_id = client.get("/api/v1/auth/me", headers=auth(farmer)).json()["id"]
    assert client.patch(f"/api/v1/expert-requests/{req['id']}/assign",
                        headers=auth(expert),
                        json={"expert_id": farmer_id}).status_code == 422
    assert client.patch("/api/v1/expert-requests/nope/assign",
                        headers=auth(expert), json={}).status_code == 404


def test_verified_diagnoses_export_csv():
    farmer, _ = register()
    expert, _ = register(role="agricultural_expert")
    admin, _ = register(role="platform_administrator")

    assert client.get("/api/v1/admin/diagnoses/verified-export.csv",
                      headers=auth(farmer)).status_code == 403

    # Upload a scan (pending_model without ML service) then expert-verify it.
    import base64
    png = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=")
    diag = client.post("/api/v1/diagnoses", headers=auth(farmer),
                       files={"image": ("leaf.png", png, "image/png")}).json()
    r = client.patch(f"/api/v1/diagnoses/{diag['id']}/verify",
                     headers=auth(expert),
                     json={"expert_verified": True,
                           "verified_label": "brown_blight"})
    assert r.status_code == 200, r.text

    for token in (expert, admin):
        r = client.get("/api/v1/admin/diagnoses/verified-export.csv",
                       headers=auth(token))
        assert r.status_code == 200, r.text
        assert r.headers["content-type"].startswith("text/csv")
        lines = r.text.strip().splitlines()
        assert lines[0].startswith("diagnosis_id,image_path,predicted_label")
        row = [ln for ln in lines if diag["id"] in ln]
        assert len(row) == 1 and "brown_blight" in row[0]
        # Metadata only: no image bytes/base64 in the export.
        assert "iVBOR" not in r.text
