"""Final role-matrix tests: every role x the permission-sensitive surface.

Roles: farmer, farm_manager, agricultural_expert, agricultural_administrator,
iot_administrator, platform_administrator (+ farm viewer membership, which is
a per-farm grant, not a global role).

Expected matrix (asserted below):
- Admin stats/users/audit read: agricultural + platform administrators.
  Role change / user patch / audit CSV export: platform administrator only.
  Translation overrides: agricultural + platform administrators.
- Expert queue/reply/assign/verify-diagnosis/verified-export:
  agricultural_expert + agricultural_administrator + platform_administrator.
- IoT device register/list/read/revoke/calibrate + sensor dashboard:
  farm owner, farm_manager member, iot_administrator, platform_administrator.
  Telemetry is device-secret authenticated, independent of user roles.
- Farm CRUD: own farm for every role; another user's farm only for
  platform_administrator or granted members (manager write, viewer read).
- Orders: buyer sees own; seller or admin roles update status.
- Finance: own records only (platform administrator override).
- Assistant/learning/disease library: every authenticated role.
"""
import base64
import os
import tempfile
import uuid

_tmp = tempfile.mkdtemp(prefix="chiya-test-roles-")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_tmp}/test.db")
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-0123456789")
os.environ.setdefault("UPLOAD_DIR", f"{_tmp}/uploads")
os.environ["ALLOW_PRIVILEGED_REGISTRATION"] = "true"

from fastapi.testclient import TestClient  # noqa: E402

from app.config import Settings, production_problems, settings  # noqa: E402
from app.main import app  # noqa: E402

settings.auth_rate_limit_per_minute = 1000
client = TestClient(app)

ROLES = ["farmer", "farm_manager", "agricultural_expert",
         "agricultural_administrator", "iot_administrator",
         "platform_administrator"]
EXPERT_ROLES = {"agricultural_expert", "agricultural_administrator",
                "platform_administrator"}
ADMIN_READ_ROLES = {"agricultural_administrator", "platform_administrator"}

PNG_1PX = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=")


def register(role="farmer"):
    email = f"rm-{role}-{uuid.uuid4().hex[:8]}@example.local"
    r = client.post("/api/v1/auth/register", json={
        "email": email, "password": "Password123!", "first_name": "Role",
        "last_name": "Matrix", "district": "Ilam", "language": "en",
        "role": role})
    assert r.status_code == 201, r.text
    body = r.json()
    return {"email": email, "token": body["access_token"],
            "id": body["user"]["id"], "role": role}


def auth(user):
    return {"Authorization": f"Bearer {user['token']}"}


def make_farm_plot(user, name="Matrix Farm"):
    farm = client.post("/api/v1/farms", headers=auth(user),
                       json={"name": name, "district": "Ilam"})
    assert farm.status_code == 201, farm.text
    farm = farm.json()
    plot = client.post(f"/api/v1/farms/{farm['id']}/plots", headers=auth(user),
                       json={"name": "Plot A", "crop": "tea"})
    assert plot.status_code == 201, plot.text
    return farm, plot.json()


def make_world():
    """Owner farmer with farm/plot/task/soil/device + one user per role."""
    owner = register("farmer")
    farm, plot = make_farm_plot(owner)
    users = {role: register(role) for role in ROLES}
    users["farmer"] = register("farmer")  # stranger farmer (not the owner)
    viewer = register("farmer")
    return owner, farm, plot, users, viewer


# --- 1. farm members ---------------------------------------------------------

def test_farm_members_manager_write_viewer_read_only():
    owner, farm, plot, users, viewer = make_world()
    manager = users["farm_manager"]

    # Only the owner manages members.
    for actor in (manager, viewer, users["agricultural_expert"],
                  users["iot_administrator"]):
        assert client.post(f"/api/v1/farms/{farm['id']}/members",
                           headers=auth(actor),
                           json={"email": viewer["email"], "role": "viewer"}
                           ).status_code == 403
    # Unknown email / owner-as-member / bad role.
    assert client.post(f"/api/v1/farms/{farm['id']}/members", headers=auth(owner),
                       json={"email": "nobody@example.local", "role": "viewer"}
                       ).status_code == 404
    assert client.post(f"/api/v1/farms/{farm['id']}/members", headers=auth(owner),
                       json={"email": owner["email"], "role": "viewer"}
                       ).status_code == 409
    assert client.post(f"/api/v1/farms/{farm['id']}/members", headers=auth(owner),
                       json={"email": viewer["email"], "role": "owner"}
                       ).status_code == 422

    r = client.post(f"/api/v1/farms/{farm['id']}/members", headers=auth(owner),
                    json={"email": manager["email"], "role": "farm_manager"})
    assert r.status_code == 201, r.text
    assert r.json()["role"] == "farm_manager"
    assert r.json()["email"] == manager["email"]
    r = client.post(f"/api/v1/farms/{farm['id']}/members", headers=auth(owner),
                    json={"email": viewer["email"], "role": "viewer"})
    assert r.status_code == 201, r.text
    members = client.get(f"/api/v1/farms/{farm['id']}/members",
                         headers=auth(owner)).json()
    assert {m["email"] for m in members} == {manager["email"], viewer["email"]}
    # Members themselves cannot list/manage members.
    assert client.get(f"/api/v1/farms/{farm['id']}/members",
                      headers=auth(manager)).status_code == 403

    # Member farms appear in list with access_role; stranger sees nothing.
    listed = {f["id"]: f for f in client.get("/api/v1/farms",
                                             headers=auth(manager)).json()}
    assert listed[farm["id"]]["access_role"] == "farm_manager"
    listed = {f["id"]: f for f in client.get("/api/v1/farms",
                                             headers=auth(viewer)).json()}
    assert listed[farm["id"]]["access_role"] == "viewer"
    assert client.get(f"/api/v1/farms/{farm['id']}",
                      headers=auth(users["farmer"])).status_code == 403

    # Manager: read/write farm, plots, tasks, soil, sensors.
    assert client.patch(f"/api/v1/farms/{farm['id']}", headers=auth(manager),
                        json={"location": "Updated by manager"}).status_code == 200
    plot2 = client.post(f"/api/v1/farms/{farm['id']}/plots", headers=auth(manager),
                        json={"name": "Plot B", "crop": "tea"})
    assert plot2.status_code == 201, plot2.text
    task = client.post("/api/v1/tasks", headers=auth(manager), json={
        "title": "Manager task", "farm_id": farm["id"], "plot_id": plot["id"]})
    assert task.status_code == 201, task.text
    # Owner sees the manager's farm task; manager can complete owner's task.
    owner_task = client.post("/api/v1/tasks", headers=auth(owner), json={
        "title": "Owner task", "farm_id": farm["id"]}).json()
    assert owner_task["id"] in {t["id"] for t in client.get(
        "/api/v1/tasks", headers=auth(manager)).json()}
    assert client.patch(f"/api/v1/tasks/{owner_task['id']}", headers=auth(manager),
                        json={"status": "completed"}).status_code == 200
    soil = client.post("/api/v1/soil-samples", headers=auth(manager), json={
        "plot_id": plot["id"], "source": "laboratory", "ph": 5.0,
        "texture": "clay_loam", "depth_cm": 120, "drainage": "well_drained",
        "annual_rainfall_mm": 1800, "mean_temp_c": 20})
    assert soil.status_code == 201, soil.text
    assert client.post(f"/api/v1/soil-samples/{soil.json()['id']}/assess",
                       headers=auth(manager),
                       json={"crop": "tea"}).status_code == 200
    assert client.get(f"/api/v1/farms/{farm['id']}/sensor-dashboard",
                      headers=auth(manager)).status_code == 200
    device = client.post("/api/v1/devices", headers=auth(manager), json={
        "plot_id": plot["id"], "name": "Manager node", "is_simulated": True})
    assert device.status_code == 201, device.text

    # Viewer: reads pass, every write is 403.
    assert client.get(f"/api/v1/farms/{farm['id']}",
                      headers=auth(viewer)).status_code == 200
    assert client.get(f"/api/v1/farms/{farm['id']}/plots",
                      headers=auth(viewer)).status_code == 200
    assert client.get(f"/api/v1/farms/{farm['id']}/sensor-dashboard",
                      headers=auth(viewer)).status_code == 200
    assert client.get(f"/api/v1/soil-samples/{soil.json()['id']}",
                      headers=auth(viewer)).status_code == 200
    for method, url, payload in [
        ("PATCH", f"/api/v1/farms/{farm['id']}", {"location": "Nope"}),
        ("POST", f"/api/v1/farms/{farm['id']}/plots", {"name": "Nope"}),
        ("PATCH", f"/api/v1/plots/{plot['id']}", {"name": "Nope"}),
        ("POST", "/api/v1/tasks", {"title": "Nope", "farm_id": farm["id"]}),
        ("PATCH", f"/api/v1/tasks/{owner_task['id']}", {"status": "pending"}),
        ("POST", "/api/v1/soil-samples", {"plot_id": plot["id"], "ph": 5.0}),
        ("POST", f"/api/v1/soil-samples/{soil.json()['id']}/assess",
         {"crop": "tea"}),
        ("POST", "/api/v1/devices",
         {"plot_id": plot["id"], "name": "Nope", "is_simulated": True}),
        ("POST", f"/api/v1/devices/{device.json()['id']}/revoke", None),
        ("POST", f"/api/v1/farms/{farm['id']}/alerts/check", {}),
    ]:
        r = client.request(method, url, headers=auth(viewer), json=payload)
        assert r.status_code == 403, (method, url, r.status_code, r.text)

    # Members never delete the farm; re-adding updates role; removal revokes.
    assert client.delete(f"/api/v1/farms/{farm['id']}",
                         headers=auth(manager)).status_code == 403
    r = client.post(f"/api/v1/farms/{farm['id']}/members", headers=auth(owner),
                    json={"email": viewer["email"], "role": "farm_manager"})
    assert r.status_code == 201 and r.json()["role"] == "farm_manager"
    assert client.patch(f"/api/v1/farms/{farm['id']}", headers=auth(viewer),
                        json={"location": "Now manager"}).status_code == 200
    r = client.delete(f"/api/v1/farms/{farm['id']}/members/{viewer['id']}",
                      headers=auth(owner))
    assert r.status_code == 200, r.text
    assert client.get(f"/api/v1/farms/{farm['id']}",
                      headers=auth(viewer)).status_code == 403
    assert client.delete(f"/api/v1/farms/{farm['id']}/members/{viewer['id']}",
                         headers=auth(owner)).status_code == 404


# --- 2. admin matrix ----------------------------------------------------------

def test_admin_matrix():
    owner, farm, plot, users, viewer = make_world()
    target = register("farmer")
    for role, user in users.items():
        expect_read = 200 if role in ADMIN_READ_ROLES else 403
        for url in ("/api/v1/admin/stats", "/api/v1/admin/users",
                    "/api/v1/admin/audit"):
            r = client.get(url, headers=auth(user))
            assert r.status_code == expect_read, (role, url, r.status_code)
        # Role change / user patch / audit export: platform admin only.
        expect_platform = 200 if role == "platform_administrator" else 403
        r = client.patch(f"/api/v1/admin/users/{target['id']}/role",
                         headers=auth(user), json={"role": "farmer"})
        assert r.status_code == expect_platform, (role, "role-change")
        r = client.patch(f"/api/v1/admin/users/{target['id']}",
                         headers=auth(user), json={"is_active": True})
        assert r.status_code == expect_platform, (role, "user-patch")
        r = client.get("/api/v1/admin/audit/export.csv", headers=auth(user))
        assert r.status_code == expect_platform, (role, "audit-export")
        # Translation overrides: both admin roles.
        r = client.put(f"/api/v1/admin/translations/en/matrix.test.{role}",
                       headers=auth(user), json={"value": "Matrix"})
        assert r.status_code == expect_read, (role, "translation")
    assert client.get("/api/v1/admin/stats").status_code == 401


# --- 3. expert matrix ---------------------------------------------------------

def test_expert_matrix():
    owner, farm, plot, users, viewer = make_world()
    diag = client.post("/api/v1/diagnoses", headers=auth(owner),
                       files={"image": ("leaf.png", PNG_1PX, "image/png")})
    assert diag.status_code == 201, diag.text
    diag_id = diag.json()["id"]

    for role, user in users.items():
        req = client.post("/api/v1/expert-requests", headers=auth(owner), json={
            "topic": "Leaf spots", "message": "Please advise",
            "farm_id": farm["id"]}).json()
        allowed = role in EXPERT_ROLES
        expect = 200 if allowed else 403
        r = client.get("/api/v1/expert-requests/queue", headers=auth(user))
        assert r.status_code == expect, (role, "queue")
        if allowed:
            assert req["id"] in {q["id"] for q in r.json()}
        r = client.patch(f"/api/v1/expert-requests/{req['id']}/assign",
                         headers=auth(user), json={})
        assert r.status_code == expect, (role, "assign")
        r = client.patch(f"/api/v1/expert-requests/{req['id']}",
                         headers=auth(user),
                         json={"reply": "Check drainage", "status": "answered"})
        assert r.status_code == expect, (role, "reply")
        r = client.patch(f"/api/v1/diagnoses/{diag_id}/verify",
                         headers=auth(user),
                         json={"expert_verified": True,
                               "verified_label": "brown_blight"})
        assert r.status_code == expect, (role, "verify")
        r = client.get("/api/v1/admin/diagnoses/verified-export.csv",
                       headers=auth(user))
        assert r.status_code == expect, (role, "verified-export")
        # Expert roles see all diagnoses; others only their own (none here).
        listed = client.get("/api/v1/diagnoses", headers=auth(user)).json()
        assert (diag_id in {d["id"] for d in listed}) is allowed, (role, "diag-list")

    # Farmer may cancel own request but never reply to it.
    req = client.post("/api/v1/expert-requests", headers=auth(owner), json={
        "topic": "Cancel me", "message": "x"}).json()
    assert client.patch(f"/api/v1/expert-requests/{req['id']}",
                        headers=auth(owner),
                        json={"reply": "self reply"}).status_code == 403
    assert client.patch(f"/api/v1/expert-requests/{req['id']}",
                        headers=auth(owner),
                        json={"status": "cancelled"}).status_code == 200


# --- 4. IoT matrix ------------------------------------------------------------

def test_iot_matrix_and_telemetry():
    owner, farm, plot, users, viewer = make_world()
    client.post(f"/api/v1/farms/{farm['id']}/members", headers=auth(owner),
                json={"email": users["farm_manager"]["email"],
                      "role": "farm_manager"})
    client.post(f"/api/v1/farms/{farm['id']}/members", headers=auth(owner),
                json={"email": viewer["email"], "role": "viewer"})
    device_managers = {"farm_manager", "iot_administrator",
                       "platform_administrator"}

    for role, user in users.items():
        # Register a device on the owner's plot.
        r = client.post("/api/v1/devices", headers=auth(user), json={
            "plot_id": plot["id"], "name": f"{role} node", "is_simulated": True})
        if role in device_managers:
            assert r.status_code == 201, (role, r.text)
            device = r.json()
            # Telemetry is device-secret auth, not user-role auth.
            headers = {"X-Device-Id": device["id"],
                       "X-Device-Secret": device["device_secret"]}
            payload = {"sequence": 1, "readings": [
                {"metric": "soil_moisture", "value": 33.0, "unit": "%"}]}
            assert client.post("/api/v1/iot/telemetry", headers=headers,
                               json=payload).status_code == 200
            bad = {"X-Device-Id": device["id"], "X-Device-Secret": "wrong"}
            assert client.post("/api/v1/iot/telemetry", headers=bad,
                               json=payload).status_code == 401
            assert client.get(f"/api/v1/devices/{device['id']}/readings",
                              headers=auth(user)).status_code == 200
            assert client.get(f"/api/v1/farms/{farm['id']}/sensor-dashboard",
                              headers=auth(user)).status_code == 200
            assert client.post(
                f"/api/v1/iot/devices/{device['id']}/calibrations",
                headers=auth(user), json={"metric": "soil_ph",
                                          "reference_value": 5.0,
                                          "measured_value": 5.2}
            ).status_code == 201
            assert client.post(f"/api/v1/devices/{device['id']}/revoke",
                               headers=auth(user)).status_code == 200
        else:
            assert r.status_code == 403, (role, r.status_code)
            assert client.get(f"/api/v1/farms/{farm['id']}/sensor-dashboard",
                              headers=auth(user)).status_code == 403

    # IoT admin sees/manages devices across farms; expert sees none of owner's.
    owner_device = client.post("/api/v1/devices", headers=auth(owner), json={
        "plot_id": plot["id"], "name": "Owner node", "is_simulated": True}).json()
    iot_list = client.get("/api/v1/devices",
                          headers=auth(users["iot_administrator"])).json()
    assert owner_device["id"] in {d["id"] for d in iot_list}
    expert_list = client.get("/api/v1/devices",
                             headers=auth(users["agricultural_expert"])).json()
    assert owner_device["id"] not in {d["id"] for d in expert_list}
    assert client.get(f"/api/v1/devices/{owner_device['id']}",
                      headers=auth(viewer)).status_code == 200  # viewer read
    assert client.post(f"/api/v1/devices/{owner_device['id']}/revoke",
                       headers=auth(viewer)).status_code == 403  # viewer write


# --- 5. farm CRUD own vs other, per role --------------------------------------

def test_farm_crud_own_vs_other_per_role():
    owner, farm, plot, users, viewer = make_world()
    for role, user in users.items():
        own_farm, _ = make_farm_plot(user, name=f"{role} own farm")
        assert client.get(f"/api/v1/farms/{own_farm['id']}",
                          headers=auth(user)).status_code == 200
        assert client.patch(f"/api/v1/farms/{own_farm['id']}", headers=auth(user),
                            json={"location": "Mine"}).status_code == 200
        # Someone else's farm: platform admin override only.
        expect = 200 if role == "platform_administrator" else 403
        assert client.get(f"/api/v1/farms/{farm['id']}",
                          headers=auth(user)).status_code == expect, role
        assert client.patch(f"/api/v1/farms/{farm['id']}", headers=auth(user),
                            json={"location": "Hijack"}).status_code == expect, role
        assert client.delete(f"/api/v1/farms/{own_farm['id']}",
                             headers=auth(user)).status_code == 200


# --- 6. orders + finance -------------------------------------------------------

def test_orders_and_finance_matrix():
    owner, farm, plot, users, viewer = make_world()
    seller = owner
    product = client.post("/api/v1/products", headers=auth(seller), json={
        "name": "Tea saplings", "price": 250, "stock_quantity": 100}).json()
    buyer = users["farmer"]

    def new_order():
        r = client.post("/api/v1/orders", headers=auth(buyer), json={
            "items": [{"product_id": product["id"], "quantity": 1}]})
        assert r.status_code == 201, r.text
        return r.json()

    order = new_order()
    assert order["status"] == "pending_payment"
    # Buyer sees own order; stranger roles do not (platform admin sees all).
    for role, user in users.items():
        listed = client.get("/api/v1/orders", headers=auth(user)).json()
        visible = order["id"] in {o["id"] for o in listed}
        assert visible is (user is buyer or role == "platform_administrator"), role
    # Status update: seller + admin roles only (buyer cannot self-confirm).
    assert client.patch(f"/api/v1/orders/{order['id']}", headers=auth(buyer),
                        json={"status": "confirmed"}).status_code == 403
    for role in ("farm_manager", "agricultural_expert", "iot_administrator"):
        o = new_order()
        assert client.patch(f"/api/v1/orders/{o['id']}",
                            headers=auth(users[role]),
                            json={"status": "confirmed"}).status_code == 403, role
    for actor in (seller, users["agricultural_administrator"],
                  users["platform_administrator"]):
        o = new_order()
        assert client.patch(f"/api/v1/orders/{o['id']}", headers=auth(actor),
                            json={"status": "confirmed"}).status_code == 200

    # Finance: own only, platform-admin override, everyone can create own.
    record = client.post("/api/v1/finance", headers=auth(owner), json={
        "kind": "income", "category": "tea sales", "amount": 1000,
        "date": "2026-12-01", "farm_id": farm["id"]})
    assert record.status_code == 201, record.text
    record = record.json()
    for role, user in users.items():
        expect = 200 if role == "platform_administrator" else 403
        assert client.get(f"/api/v1/finance/{record['id']}",
                          headers=auth(user)).status_code == expect, role
        assert client.patch(f"/api/v1/finance/{record['id']}", headers=auth(user),
                            json={"amount": 1}).status_code == expect, role
        own = client.post("/api/v1/finance", headers=auth(user), json={
            "kind": "expense", "category": "inputs", "amount": 10,
            "date": "2026-12-02"})
        assert own.status_code == 201, role
        listed = client.get("/api/v1/finance", headers=auth(user)).json()
        if role != "platform_administrator":
            assert record["id"] not in {r["id"] for r in listed}, role


# --- 7. content access for every role ------------------------------------------

def test_assistant_learning_disease_all_roles():
    owner, farm, plot, users, viewer = make_world()
    for role, user in list(users.items()) + [("viewer", viewer), ("owner", owner)]:
        r = client.post("/api/v1/assistant/ask", headers=auth(user),
                        json={"question": "What soil pH is best for tea?"})
        assert r.status_code == 200 and r.json()["citations"], role
        lessons = client.get("/api/v1/learning/lessons", headers=auth(user))
        assert lessons.status_code == 200 and len(lessons.json()) >= 1, role
        diseases = client.get("/api/v1/disease-library", headers=auth(user))
        assert diseases.status_code == 200, role
        assert len(diseases.json()["diseases"]) == 6, role
    assert client.post("/api/v1/assistant/ask",
                       json={"question": "pH?"}).status_code == 401
    assert client.get("/api/v1/learning/lessons").status_code == 401
    assert client.get("/api/v1/disease-library").status_code == 401


# --- 8. seeded role users + production hardening --------------------------------

def test_seed_role_users_idempotent_and_manager_membership():
    from app.seed import seed
    seed()
    seed()  # idempotent: no duplicates, no crash on existing DB
    expected = {
        "demo@chiyasathi.local": ("Demo1234!", "farmer"),
        "manager@chiyasathi.local": ("Role1234!", "farm_manager"),
        "expert@chiyasathi.local": ("Role1234!", "agricultural_expert"),
        "agriadmin@chiyasathi.local": ("Role1234!", "agricultural_administrator"),
        "iotadmin@chiyasathi.local": ("Role1234!", "iot_administrator"),
        "admin@chiyasathi.local": ("Admin1234!", "platform_administrator"),
    }
    tokens = {}
    for email, (password, role) in expected.items():
        r = client.post("/api/v1/auth/login",
                        json={"email": email, "password": password})
        assert r.status_code == 200, (email, r.text)
        assert r.json()["user"]["role"] == role, email
        tokens[email] = r.json()["access_token"]
    # Manager is a farm_manager member of the demo farm and can write to it.
    demo_farms = client.get("/api/v1/farms", headers={
        "Authorization": f"Bearer {tokens['demo@chiyasathi.local']}"}).json()
    assert demo_farms, "demo farm seeded"
    manager_farms = client.get("/api/v1/farms", headers={
        "Authorization": f"Bearer {tokens['manager@chiyasathi.local']}"}).json()
    demo_farm = next(f for f in manager_farms
                     if f["id"] == demo_farms[0]["id"])
    assert demo_farm["access_role"] == "farm_manager"
    # Exactly one account per seeded email (admin user list, platform admin).
    all_users = client.get("/api/v1/admin/users?limit=200", headers={
        "Authorization": f"Bearer {tokens['admin@chiyasathi.local']}"}).json()
    for email in expected:
        assert sum(1 for u in all_users if u["email"] == email) == 1, email


def test_production_hardening_and_request_id():
    weak = Settings(environment="production", jwt_secret="change-me",
                    jwt_secret_from_env=True, cors_origins=["*"],
                    database_url="sqlite:///./x.db",
                    allow_privileged_registration=True)
    problems = production_problems(weak)
    assert len(problems) == 4, problems
    unset = Settings(environment="production", jwt_secret="x" * 48,
                     jwt_secret_from_env=False,
                     cors_origins=["https://example.com"],
                     database_url="postgresql+psycopg://u:p@h/db",
                     allow_privileged_registration=False)
    assert any("JWT_SECRET is not set" in p for p in production_problems(unset))
    strong = Settings(environment="production", jwt_secret="s" * 48,
                      jwt_secret_from_env=True,
                      cors_origins=["https://example.com"],
                      database_url="postgresql+psycopg://u:p@h/db",
                     allow_privileged_registration=False)
    assert production_problems(strong) == []
    dev = Settings(environment="development", jwt_secret="change-me",
                   jwt_secret_from_env=False, cors_origins=["*"],
                   database_url="sqlite:///./x.db",
                   allow_privileged_registration=True)
    assert production_problems(dev) == []  # dev stays frictionless

    r = client.get("/health", headers={"X-Request-ID": "matrix-req-1"})
    assert r.headers["x-request-id"] == "matrix-req-1"
    r = client.get("/health", headers={"X-Request-ID": "bad id with spaces!"})
    assert r.headers["x-request-id"] != "bad id with spaces!"
    assert r.headers["x-content-type-options"] == "nosniff"
