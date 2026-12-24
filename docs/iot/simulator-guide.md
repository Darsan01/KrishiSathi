# Sensor Simulator Guide (Local Testing Without Hardware)

Purpose: prove the complete sensor flow on your own device — ingestion,
validation, dedup, storage, dashboard freshness/labelling — **without any
physical sensor**. All simulator data is flagged `is_simulated=true` at the
device and payload level and must be displayed as simulated development
data, never as live physical measurements.

## The flow being tested

```
tools/sensor-simulator (Python CLI or browser page)
  -> POST /api/v1/iot/telemetry   headers: X-Device-Id, X-Device-Secret
  -> FastAPI: device auth, metric/unit/range validation,
     dedup by (device_id, sequence), last-seen update
  -> database: sensor_readings history (never overwritten)
  -> web/mobile sensor dashboard: value + unit + timestamp + source device
     + freshness (live / last known / offline) + simulated label
```

The ESP32 firmware (`firmware/esp32/`) sends the same readings shape over
MQTT (`docs/iot/mqtt-topics.md`), so switching from simulator to hardware
changes transport and `is_simulated`, not platform logic.

## Step-by-step (local, VS Code)

1. Start the backend: from `services/api`,
   `uvicorn app.main:app --reload --port 8000`.
2. Start the web app and log in as the demo user; make sure a farm and plot
   exist (seed data or create them in the UI).
3. Send one simulated payload:
   ```bash
   cd tools/sensor-simulator
   pip install -r requirements.txt
   python simulator.py --once
   ```
   First run logs in as the demo user, registers a device named
   "SIMULATED sensor node (development)" with `is_simulated=true`, prints
   its ID/secret once, and posts telemetry. Expect an `accepted` log line.
4. Open the sensor dashboard for that plot. Verify: all eight metrics
   (soil_moisture %, soil_temperature C, soil_ph, ec mS/cm,
   air_temperature C, humidity %, rainfall mm, leaf_wetness %) show with
   units, a current timestamp, the simulated device as source, and a
   simulated-data label.
5. Run continuously and watch it update:
   `python simulator.py --interval 10 --device-id <id> --device-secret <secret>`
6. Browser alternative: open `tools/sensor-simulator/index.html`, paste the
   device ID/secret from step 3, click **Start**. Same checks as step 4,
   plus the live log/cards/chart on the simulator page itself.
7. Offline check: stop the simulator. After the freshness window the
   dashboard must show the device offline / readings as "last known at
   {time}" — stale values must never keep presenting as live.
8. Dedup check (optional): re-send with the same `--sequence-start` value;
   the second payload must not create duplicate history rows.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| `cannot reach API` | Backend not running, or wrong `--api-url`/port |
| Login failed | Demo user not seeded, or wrong `--email/--password` |
| No farm/plot found | Create/seed a farm + plot, or pass `--plot-id` |
| 401/403 on telemetry | Wrong device ID/secret, or device revoked |
| 422 on telemetry | Metric name/unit/range rejected — compare payload with `docs/iot/mqtt-topics.md` |
| Browser CORS error | API CORS must allow the simulator page origin in development |
| Dashboard shows no simulated label | Bug — simulated data must always be labelled; do not ship |

## What this does and does not prove

Proves: API ingestion contract, auth, validation, dedup, storage, dashboard
rendering/freshness/labelling, offline-state behaviour.
Does **not** prove: ESP32 firmware compiles/flashes, sensor wiring or
calibration, MQTT/TLS on a real broker, radio/power behaviour in a tea plot,
or measurement accuracy. Those remain outstanding until bench/field hardware
testing (see `docs/iot/installation-guide.md` and
`docs/iot/hardware-compatibility.md`). Cheap combined NPK/pH/EC probes, when
eventually fitted, are not laboratory-grade and need lab cross-validation.
