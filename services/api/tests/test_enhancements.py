"""Enhancements: soil lab, GIS, satellite, disease risk, irrigation, yield.
Honesty assertions: lab vs IoT never mixed, indices not diagnosis, risk
never confirmed outbreak, relay recommendation-only, forecast gated."""
import os, tempfile, uuid
_tmp = tempfile.mkdtemp(prefix="chiya-test-enh-")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_tmp}/test.db")
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-0123456789")
os.environ.setdefault("UPLOAD_DIR", f"{_tmp}/uploads")
os.environ["ALLOW_PRIVILEGED_REGISTRATION"] = "true"
from fastapi.testclient import TestClient  # noqa: E402
from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402
settings.auth_rate_limit_per_minute = 1000
client = TestClient(app)
POLYGON = {"type": "Polygon", "coordinates": [[
    [87.90, 26.90], [87.91, 26.90], [87.91, 26.91], [87.90, 26.91],
    [87.90, 26.90]]]}

def register():
    email = f"enh-{uuid.uuid4().hex[:8]}@example.local"
    r = client.post("/api/v1/auth/register", json={
        "email": email, "password": "Password123!", "first_name": "Enh",
        "last_name": "Test", "district": "Ilam", "language": "en"})
    assert r.status_code == 201, r.text
    return {"email": email, "token": r.json()["access_token"],
            "id": r.json()["user"]["id"]}

def auth(u): return {"Authorization": f"Bearer {u['token']}"}

def world():
    u = register()
    farm = client.post("/api/v1/farms", headers=auth(u),
                       json={"name": "Enh Farm", "district": "Ilam"}).json()
    plot = client.post(f"/api/v1/farms/{farm['id']}/plots", headers=auth(u),
                       json={"name": "Plot A", "crop": "tea",
                             "elevation_m": 1200, "slope_deg": 8}).json()
    return u, farm, plot

def add_readings(u, plot, readings):
    dev = client.post("/api/v1/devices", headers=auth(u), json={
        "plot_id": plot["id"], "name": "sim", "is_simulated": True})
    assert dev.status_code == 201, dev.text
    dev = dev.json()
    r = client.post("/api/v1/iot/telemetry", headers={
        "X-Device-Id": dev["id"], "X-Device-Secret": dev["device_secret"]},
        json={"sequence": 1, "readings": readings})
    assert r.status_code in (200, 201), r.text
    return dev

def test_soil_lab_manual_upload_confirm_compare():
    u, farm, plot = world()
    r = client.post("/api/v1/soil-lab-reports", headers=auth(u), json={
        "plot_id": plot["id"], "lab_name": "Ilam Soil Lab",
        "sample_date": "2026-12-01", "depth_cm": 30,
        "parameters": {"ph": 4.9, "organic_matter_pct": 3.2}})
    assert r.status_code == 201, r.text
    assert r.json()["source"] == "laboratory" and r.json()["confirmed"]
    up = client.post("/api/v1/soil-lab-reports/upload", headers=auth(u),
                     data={"plot_id": plot["id"], "lab_name": "Lab B"},
                     files={"file": ("report.pdf", b"%PDF-1.4 fake",
                                     "application/pdf")})
    assert up.status_code == 201, up.text
    draft = up.json()
    assert draft["confirmed"] is False and draft["parameters"] == {}
    conf = client.patch(
        f"/api/v1/soil-lab-reports/{draft['id']}/confirm", headers=auth(u),
        json={"parameters": {"ph": 5.1}, "sample_date": "2026-12-10"})
    assert conf.status_code == 200 and conf.json()["confirmed"]
    add_readings(u, plot, [
        {"metric": "soil_ph", "value": 5.4, "unit": "pH"},
        {"metric": "soil_moisture", "value": 33.0, "unit": "%"}])
    cmp = client.get("/api/v1/soil-lab-reports/compare",
                     params={"plot_id": plot["id"]}, headers=auth(u))
    assert cmp.status_code == 200, cmp.text
    body = cmp.json()
    assert len(body["historical_laboratory"]) == 2
    assert body["latest_laboratory"]["source"] == "laboratory"
    assert body["latest_laboratory"]["parameters"]["ph"] == 5.1
    assert body["latest_iot"]["soil_ph"]["source"] == "iot_sensor"
    assert body["latest_iot"]["soil_ph"]["value"] == 5.4
    assert body["latest_iot"]["soil_ph"]["is_simulated"] is True
    other = register()
    assert client.get("/api/v1/soil-lab-reports/compare",
                      params={"plot_id": plot["id"]},
                      headers=auth(other)).status_code == 403

def test_gis_boundary_area_and_validation():
    u, farm, plot = world()
    r = client.put(f"/api/v1/plots/{plot['id']}/boundary", headers=auth(u),
                   json={"boundary_geojson": POLYGON})
    assert r.status_code == 200, r.text
    assert 90 < r.json()["area_ha_estimated"] < 130  # ~1.1km x 1.1km
    assert "estimated" in r.json()["area_source"]
    bad = client.put(f"/api/v1/plots/{plot['id']}/boundary", headers=auth(u),
                     json={"boundary_geojson": {"type": "Point",
                                                 "coordinates": [87.9, 26.9]}})
    assert bad.status_code == 422
    client.put(f"/api/v1/farms/{farm['id']}/boundary", headers=auth(u),
               json={"boundary_geojson": {"type": "Feature",
                                          "geometry": POLYGON}})
    gis = client.get(f"/api/v1/gis/farms/{farm['id']}", headers=auth(u))
    assert gis.status_code == 200
    assert gis.json()["plots"][0]["elevation_m"] == 1200
    assert gis.json()["plots"][0]["terrain_source"].endswith("not_measured")
    other = register()
    assert client.get(f"/api/v1/gis/farms/{farm['id']}",
                      headers=auth(other)).status_code == 403

def test_satellite_status_import_trend():
    u, farm, plot = world()
    st = client.get("/api/v1/satellite/status", headers=auth(u))
    assert st.status_code == 200
    assert st.json()["provider"] == "Copernicus Sentinel-2"
    assert st.json()["configured"] is False  # no env creds in tests
    for day, ndvi in [(1, 0.62), (11, 0.58)]:
        r = client.post("/api/v1/satellite/observations", headers=auth(u),
                        json={"plot_id": plot["id"],
                              "observed_at": f"2026-12-{day:02d}T05:00:00Z",
                              "source": "Copernicus Sentinel-2 L2A",
                              "scene_id": f"S2-{day}", "ndvi": ndvi,
                              "ndmi": 0.21, "cloud_cover_percent": 12,
                              "resolution_m": 10})
        assert r.status_code == 201, r.text
    obs = client.get(f"/api/v1/satellite/plots/{plot['id']}/observations",
                     headers=auth(u))
    assert obs.status_code == 200
    assert [t["ndvi"] for t in obs.json()["trend"]] == [0.62, 0.58]
    assert obs.json()["disclaimer_key"] == "satellite.indices_not_diagnosis"
    bad = client.post("/api/v1/satellite/observations", headers=auth(u),
                      json={"plot_id": plot["id"],
                            "observed_at": "2026-12-01T05:00:00Z",
                            "source": "", "ndvi": 2})
    assert bad.status_code == 422

def test_disease_risk_levels_and_honesty():
    u, farm, plot = world()
    empty = client.get(f"/api/v1/disease-risk/plots/{plot['id']}",
                       headers=auth(u)).json()
    assert empty["level"] == "insufficient_data"
    assert empty["confirmed_outbreak"] is False
    add_readings(u, plot, [
        {"metric": "leaf_wetness", "value": 80, "unit": "%"},
        {"metric": "humidity", "value": 92, "unit": "%"},
        {"metric": "air_temperature", "value": 24, "unit": "C"},
        {"metric": "rainfall", "value": 8, "unit": "mm"}])
    risk = client.get(f"/api/v1/disease-risk/plots/{plot['id']}",
                      headers=auth(u)).json()
    assert risk["level"] == "high" and risk["data_completeness"] == 1.0
    assert risk["confirmed_outbreak"] is False
    assert risk["explanation_keys"]
    assert "not" in risk["thresholds_note"]

def test_irrigation_crud_recommendation_relay():
    u, farm, plot = world()
    rec = client.get(f"/api/v1/irrigation/plots/{plot['id']}/recommendation",
                     headers=auth(u)).json()
    assert rec["status"] == "insufficient_data"
    assert rec["mode"] == "recommendation_only"
    add_readings(u, plot, [{"metric": "soil_moisture", "value": 15,
                            "unit": "%"}])
    rec = client.get(f"/api/v1/irrigation/plots/{plot['id']}/recommendation",
                     headers=auth(u)).json()
    assert rec["status"] == "consider_irrigation"
    created = client.post("/api/v1/irrigation", headers=auth(u), json={
        "plot_id": plot["id"], "duration_minutes": 45, "water_litres": 900,
        "method": "drip"})
    assert created.status_code == 201, created.text
    rid = created.json()["id"]
    assert client.patch(f"/api/v1/irrigation/{rid}", headers=auth(u),
                        json={"water_litres": 950}).json()["water_litres"] == 950
    assert len(client.get("/api/v1/irrigation", params={"plot_id": plot["id"]},
                          headers=auth(u)).json()) == 1
    relay = client.get("/api/v1/irrigation/relay/status",
                       headers=auth(u)).json()
    assert relay["enabled"] is False
    assert relay["mode"] == "recommendation_only"
    stop = client.post("/api/v1/irrigation/relay/emergency-stop",
                       headers=auth(u)).json()
    assert stop["emergency_stopped"] is True and stop["enabled"] is False
    other = register()
    assert client.delete(f"/api/v1/irrigation/{rid}",
                         headers=auth(other)).status_code == 403
    assert client.delete(f"/api/v1/irrigation/{rid}",
                         headers=auth(u)).status_code == 200

def test_yield_analytics_and_forecast_gate():
    u, farm, plot = world()
    for i in range(3):
        r = client.post("/api/v1/harvest", headers=auth(u), json={
            "plot_id": plot["id"], "crop": "tea", "quantity_kg": 100 + i * 10,
            "quality_grade": "fine", "date": f"2026-0{3+i}-15"})
        assert r.status_code == 201, r.text
    for kind, cat, amt in [("expense", "labour", 5000),
                           ("expense", "fertiliser", 3000),
                           ("income", "tea_sales", 20000)]:
        r = client.post("/api/v1/finance", headers=auth(u), json={
            "farm_id": farm["id"], "kind": kind, "category": cat,
            "amount": amt, "date": "2026-06-01"})
        assert r.status_code == 201, r.text
    ya = client.get("/api/v1/yield-analytics",
                    params={"farm_id": farm["id"]}, headers=auth(u))
    assert ya.status_code == 200, ya.text
    body = ya.json()
    assert body["total_harvest_kg"] == 330
    assert body["labour_cost"] == 5000 and body["fertiliser_cost"] == 3000
    assert body["revenue"] == 20000 and body["profit"] == 12000
    assert body["quality_counts"] == {"fine": 3}
    assert body["forecast"]["status"] == "insufficient_data"
    for i in range(3):
        client.post("/api/v1/harvest", headers=auth(u), json={
            "plot_id": plot["id"], "crop": "tea", "quantity_kg": 130,
            "date": f"2026-0{6+i}-15"})
    body = client.get("/api/v1/yield-analytics",
                      params={"farm_id": farm["id"]}, headers=auth(u)).json()
    assert body["forecast"]["status"] == "experimental"
    assert body["forecast"]["next_harvest_kg_estimate"] == 130
    other = register()
    assert client.get("/api/v1/yield-analytics",
                      params={"farm_id": farm["id"]},
                      headers=auth(other)).status_code == 403
