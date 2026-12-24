"""Phase-5 backend tests: finance, harvest, diagnosis verification,
soil CSV import, tomato/cabbage profiles, security headers, backup export."""
import os
import tempfile
import uuid

_tmp = tempfile.mkdtemp(prefix="chiya-test5-")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_tmp}/test.db")
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-0123456789")
os.environ.setdefault("UPLOAD_DIR", f"{_tmp}/uploads")
os.environ["ALLOW_PRIVILEGED_REGISTRATION"] = "true"

from fastapi.testclient import TestClient  # noqa: E402

from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402

settings.auth_rate_limit_per_minute = 1000
client = TestClient(app)


def register(role="farmer"):
    email = f"p5-{uuid.uuid4().hex[:10]}@example.local"
    r = client.post("/api/v1/auth/register", json={
        "email": email, "password": "Password123!", "first_name": "Phase",
        "last_name": "Five", "district": "Ilam", "language": "en", "role": role})
    assert r.status_code == 201, r.text
    return r.json()


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def make_farm_plot(token):
    farm = client.post("/api/v1/farms", headers=auth(token),
                       json={"name": "P5 Farm", "district": "Ilam"}).json()
    plot = client.post(f"/api/v1/farms/{farm['id']}/plots", headers=auth(token),
                       json={"name": "Plot A", "crop": "tea"}).json()
    return farm, plot


def test_finance_crud_summary_and_ownership():
    body = register(); token = body["access_token"]
    other = register()["access_token"]
    farm, _plot = make_farm_plot(token)

    r = client.post("/api/v1/finance", headers=auth(token), json={
        "farm_id": farm["id"], "kind": "income", "category": "tea_sales",
        "amount": 50000, "currency": "npr", "note": "green leaf",
        "date": "2026-12-01"})
    assert r.status_code == 201, r.text
    rec = r.json()
    assert rec["currency"] == "NPR" and rec["date"] == "2026-12-01"
    client.post("/api/v1/finance", headers=auth(token), json={
        "kind": "expense", "category": "fertilizer", "amount": 12000,
        "date": "2026-12-02"})
    client.post("/api/v1/finance", headers=auth(token), json={
        "kind": "expense", "category": "labour", "amount": 8000,
        "date": "2026-12-03"})
    assert client.post("/api/v1/finance", headers=auth(token), json={
        "kind": "income", "category": "x", "amount": -5,
        "date": "2026-12-01"}).status_code == 422
    # Another farmer's farm cannot be attached.
    other_farm, _ = make_farm_plot(other)
    assert client.post("/api/v1/finance", headers=auth(token), json={
        "farm_id": other_farm["id"], "kind": "income", "category": "x",
        "amount": 10, "date": "2026-12-01"}).status_code == 403

    summary = client.get("/api/v1/finance/summary", headers=auth(token)).json()
    assert summary["total_income"] == 50000
    assert summary["total_expense"] == 20000
    assert summary["balance"] == 30000 and summary["records"] == 3
    cats = {(c["category"], c["kind"]): c["total"]
            for c in summary["by_category"]}
    assert cats[("tea_sales", "income")] == 50000
    assert cats[("fertilizer", "expense")] == 12000
    assert summary["by_currency"][0]["balance"] == 30000

    rows = client.get("/api/v1/finance?kind=expense",
                      headers=auth(token)).json()
    assert len(rows) == 2 and all(r["kind"] == "expense" for r in rows)
    assert client.get(f"/api/v1/finance/{rec['id']}",
                      headers=auth(other)).status_code == 403
    assert client.get("/api/v1/finance/summary",
                      headers=auth(other)).json()["records"] == 0

    patched = client.patch(f"/api/v1/finance/{rec['id']}", headers=auth(token),
                           json={"amount": 55000}).json()
    assert patched["amount"] == 55000
    assert client.delete(f"/api/v1/finance/{rec['id']}",
                         headers=auth(token)).status_code == 200
    assert client.get(f"/api/v1/finance/{rec['id']}",
                      headers=auth(token)).status_code == 404


def test_harvest_crud_summary_and_ownership():
    body = register(); token = body["access_token"]
    other = register()["access_token"]
    _farm, plot = make_farm_plot(token)

    r = client.post("/api/v1/harvest", headers=auth(token), json={
        "plot_id": plot["id"], "crop": "tea", "quantity_kg": 120.5,
        "quality_grade": "fine", "date": "2026-12-10", "note": "first flush"})
    assert r.status_code == 201, r.text
    rec = r.json()
    client.post("/api/v1/harvest", headers=auth(token), json={
        "crop": "tea", "quantity_kg": 79.5, "date": "2026-12-11"})
    client.post("/api/v1/harvest", headers=auth(token), json={
        "crop": "ginger", "quantity_kg": 40, "date": "2026-12-11"})
    assert client.post("/api/v1/harvest", headers=auth(token), json={
        "crop": "tea", "quantity_kg": 0,
        "date": "2026-12-11"}).status_code == 422

    summary = client.get("/api/v1/harvest/summary", headers=auth(token)).json()
    assert summary["total_kg"] == 240 and summary["records"] == 3
    by_crop = {c["crop"]: c for c in summary["by_crop"]}
    assert by_crop["tea"]["total_kg"] == 200 and by_crop["tea"]["records"] == 2
    assert by_crop["ginger"]["total_kg"] == 40

    assert client.get(f"/api/v1/harvest/{rec['id']}",
                      headers=auth(other)).status_code == 403
    patched = client.patch(f"/api/v1/harvest/{rec['id']}", headers=auth(token),
                           json={"quality_grade": "premium"}).json()
    assert patched["quality_grade"] == "premium"
    assert client.delete(f"/api/v1/harvest/{rec['id']}",
                         headers=auth(token)).status_code == 200
    assert client.get("/api/v1/harvest/summary",
                      headers=auth(token)).json()["total_kg"] == 119.5


def test_diagnosis_verify_rbac_audit_notification():
    farmer = register(); token = farmer["access_token"]
    expert = register(role="agricultural_expert")["access_token"]
    admin = register(role="platform_administrator")["access_token"]

    # Tiny valid JPEG header bytes; ML service absent -> pending_model.
    jpeg = bytes.fromhex("ffd8ffe000104a46494600010100000100010000ffd9")
    r = client.post("/api/v1/diagnoses", headers=auth(token),
                    files={"image": ("leaf.jpg", jpeg, "image/jpeg")})
    assert r.status_code == 201, r.text
    diagnosis = r.json()

    # Farmer cannot verify own diagnosis.
    assert client.patch(f"/api/v1/diagnoses/{diagnosis['id']}/verify",
                        headers=auth(token),
                        json={"expert_verified": True,
                              "verified_label": "brown_blight"}
                        ).status_code == 403
    r = client.patch(f"/api/v1/diagnoses/{diagnosis['id']}/verify",
                     headers=auth(expert),
                     json={"expert_verified": True,
                           "verified_label": "brown_blight"})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["expert_verified"] is True
    assert out["verified_label"] == "brown_blight"
    assert out["verified_by"] and out["verified_at"]
    assert out["notification_created"] is True
    # Model prediction untouched by expert label.
    assert out["predicted_label"] == diagnosis["predicted_label"]

    notes = client.get("/api/v1/notifications", headers=auth(token)).json()
    assert any(n["title_key"] == "scan.expert_verified" for n in notes)
    audit_rows = client.get("/api/v1/admin/audit", headers=auth(admin)).json()
    rows = audit_rows if isinstance(audit_rows, list) else audit_rows.get("items", [])
    assert any(a["action"] == "diagnosis.verify" for a in rows)

    # Un-verify clears expert fields.
    out = client.patch(f"/api/v1/diagnoses/{diagnosis['id']}/verify",
                       headers=auth(expert),
                       json={"expert_verified": False}).json()
    assert out["expert_verified"] is False
    assert out["verified_label"] is None and out["verified_by"] is None
    assert client.patch("/api/v1/diagnoses/nope/verify", headers=auth(expert),
                        json={"expert_verified": True}).status_code == 404


def test_soil_csv_import_row_errors_and_cap():
    body = register(); token = body["access_token"]
    other = register()["access_token"]
    _farm, plot = make_farm_plot(token)
    _ofarm, other_plot = make_farm_plot(other)

    csv_text = (
        "plot_id,source,ph,annual_rainfall_mm,mean_temp_c,texture\n"
        f"{plot['id']},laboratory,5.0,1800,20,clay loam\n"
        f"{plot['id']},farmer_input,not-a-number,1800,20,loam\n"
        f"{other_plot['id']},laboratory,5.1,1800,20,loam\n"
        ",laboratory,5.2,1800,20,loam\n"
        f"{plot['id']},laboratory,5.3,1900,21,loam\n"
    )
    r = client.post("/api/v1/soil-samples/import-csv", headers=auth(token),
                    files={"file": ("soil.csv", csv_text.encode(), "text/csv")})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["created"] == 2 and out["total_rows"] == 5
    assert [e["row"] for e in out["errors"]] == [3, 4, 5]
    samples = client.get("/api/v1/soil-samples", headers=auth(token)).json()
    assert len(samples) == 2
    assert {s["ph"] for s in samples} == {5.0, 5.3}

    # Missing plot_id header and >500 rows are rejected whole-file.
    r = client.post("/api/v1/soil-samples/import-csv", headers=auth(token),
                    files={"file": ("x.csv", b"ph\n5.0\n", "text/csv")})
    assert r.status_code == 422
    big = "plot_id,ph\n" + "".join(f"{plot['id']},5.0\n" for _ in range(501))
    r = client.post("/api/v1/soil-samples/import-csv", headers=auth(token),
                    files={"file": ("big.csv", big.encode(), "text/csv")})
    assert r.status_code == 422


def test_tomato_cabbage_profiles_and_vegetables_honesty():
    body = register(); token = body["access_token"]
    _farm, plot = make_farm_plot(token)
    sample = client.post("/api/v1/soil-samples", headers=auth(token), json={
        "plot_id": plot["id"], "source": "laboratory", "ph": 6.2,
        "annual_rainfall_mm": 900, "mean_temp_c": 22,
        "texture": "loam", "drainage": "good", "depth_cm": 80}).json()
    r = client.post("/api/v1/suitability/compare", headers=auth(token), json={
        "soil_sample_id": sample["id"],
        "crops": ["tomato", "cabbage", "vegetables"]})
    assert r.status_code == 200, r.text
    results = {x["crop"]: x for x in r.json()["results"]}
    for crop in ("tomato", "cabbage"):
        assert results[crop]["classification"] == "suitable", results[crop]
        assert results[crop]["profile_status"] == "verified"
        assert "EcoCrop" in results[crop]["sources"][0]["reference"]
    assert "id=1379" in results["tomato"]["sources"][0]["reference"]
    assert "id=554" in results["cabbage"]["sources"][0]["reference"]
    assert results["vegetables"]["classification"] == "insufficient_data"
    assert results["vegetables"]["score"] is None


def test_security_headers_and_backup_export():
    body = register(); token = body["access_token"]
    farm, plot = make_farm_plot(token)
    client.post("/api/v1/finance", headers=auth(token), json={
        "farm_id": farm["id"], "kind": "income", "category": "tea_sales",
        "amount": 1000, "date": "2026-12-01"})
    client.post("/api/v1/harvest", headers=auth(token), json={
        "plot_id": plot["id"], "crop": "tea", "quantity_kg": 25,
        "date": "2026-12-05"})
    # Device with a secret that must never appear in the backup.
    device = client.post("/api/v1/devices", headers=auth(token), json={
        "plot_id": plot["id"], "name": "Node", "is_simulated": True}).json()

    r = client.get("/api/v1/farms", headers=auth(token))
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert r.headers["referrer-policy"] == "no-referrer"
    assert r.headers["cache-control"] == "no-store"
    health = client.get("/health")
    assert health.headers["x-frame-options"] == "DENY"

    r = client.get("/api/v1/export/backup.json", headers=auth(token))
    assert r.status_code == 200, r.text
    assert "attachment" in r.headers["content-disposition"]
    payload = r.json()
    assert payload["backup_version"] == 1
    assert len(payload["farms"]) == 1 and len(payload["plots"]) == 1
    assert len(payload["finance"]) == 1 and len(payload["harvest"]) == 1
    assert "diagnoses" in payload and "tasks" in payload
    text = r.text.lower()
    for forbidden in ("password", "refresh_token", "access_token",
                      "secret_hash", "device_secret", "totp",
                      device["device_secret"].lower()):
        assert forbidden not in text, forbidden
