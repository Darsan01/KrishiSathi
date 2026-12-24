# Chiya Sathi Sensor Simulator

**SIMULATED DATA ONLY.** This tool exists so the complete sensor flow can be
tested locally in VS Code / on your own device **without any physical
sensor**:

```
simulator (CLI or browser page)
  -> POST /api/v1/iot/telemetry   (X-Device-Id / X-Device-Secret)
  -> FastAPI validation + dedup by (device_id, sequence)
  -> database (device + readings flagged is_simulated=true)
  -> web/mobile sensor dashboard (labelled "Simulated development data")
```

A real ESP32 node (`firmware/esp32/`) later uses the same payload contract
over MQTT, so nothing in the platform changes when hardware arrives.

## Prerequisites

1. Backend running locally (from `services/api`):
   `uvicorn app.main:app --reload --port 8000`
2. A user account (demo/seed user) with at least one farm and plot —
   or an already-registered simulated device ID + secret.

## Option A — Python simulator (recommended first run)

```bash
cd tools/sensor-simulator
python -m venv .venv
# Windows: .venv\Scripts\activate   |   macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

# Send ONE payload (auto-registers a simulated device as the demo user):
python simulator.py --once

# Send continuously every 10 seconds:
python simulator.py --interval 10

# Reuse the device printed on first run (avoids registering a new one):
python simulator.py --interval 10 --device-id <uuid> --device-secret <secret>

# Other options:
python simulator.py --help
```

Useful flags: `--api-url` (default `http://localhost:8000`), `--email` /
`--password` (demo user, local only), `--plot-id`, `--count N`,
`--sequence-start`, `--seed` (reproducible values). Environment equivalents:
`CHIYA_API_URL`, `CHIYA_DEVICE_ID`, `CHIYA_DEVICE_SECRET`, `CHIYA_EMAIL`,
`CHIYA_PASSWORD`, `CHIYA_PLOT_ID`. Never commit a real device secret.

Expected output:

```
========================================================================
  SIMULATED SENSOR DATA — not physical measurements
========================================================================
[simulator] logging in as demo@chiyasathi.local to register a SIMULATED device…
[simulator] registered SIMULATED device <uuid>
[SIMULATED] seq=... accepted (201): soil_moisture=34.1%, soil_temperature=21.5C, …
```

Then open the web/mobile sensor dashboard for that plot: readings appear
with units, timestamps, source device, freshness (live/last known/offline)
and a clear simulated-data label. Stop the simulator and wait — the device
must flip to offline/last-known, never keep showing stale values as live.

## Option B — Simulator website (browser)

1. Run Option A once (or register a device with `is_simulated=true` in the
   app) and note the device ID + secret.
2. Open `index.html` in your browser (double-click, or VS Code Live Server).
3. Enter API URL (`http://localhost:8000`), device ID and secret.
4. Click **Start sending simulated readings**. Watch the live cards, soil
   moisture chart and log; check the dashboard updates. **Stop** when done.

The secret is held in tab memory only and never stored. If the browser
blocks requests, the API's CORS configuration must allow your local page
origin (e.g. `http://127.0.0.1:5500` for Live Server, or `null` for
`file://` in development only).

## Payload contract

```json
{
  "sequence": 1735689600,
  "recorded_at": "2026-12-22T10:15:30Z",
  "quality": "good",
  "is_simulated": true,
  "readings": [
    {"metric": "soil_moisture", "value": 34.1, "unit": "%"},
    {"metric": "soil_temperature", "value": 21.5, "unit": "C"},
    {"metric": "soil_ph", "value": 4.9, "unit": "pH"},
    {"metric": "ec", "value": 0.42, "unit": "mS/cm"},
    {"metric": "air_temperature", "value": 24.0, "unit": "C"},
    {"metric": "humidity", "value": 76, "unit": "%"},
    {"metric": "rainfall", "value": 0.0, "unit": "mm"},
    {"metric": "leaf_wetness", "value": 35, "unit": "%"}
  ]
}
```

Sequence numbers start at the current epoch second by default so restarting
the simulator never collides with the server's `(device_id, sequence)` dedup
key. Values random-walk around plausible tea-plot ranges and react loosely
to simulated rain — a development fixture, **not** an agronomic model and
never a substitute for laboratory soil analysis.
