# Chiya Sathi ESP32 Firmware

ESP32 / ESP32-S3 tea-plot node: capacitive soil moisture, DS18B20 soil
temperature, SHT31 air temperature/humidity, MQTT over TLS, offline
buffering, heartbeat + Last Will, per-device credentials.

> **Status — read first:** this firmware was **written but not compiled,
> flashed, or tested on physical hardware** in the environment where it was
> authored (no Arduino toolchain or ESP32 available there). Treat it as a
> bench-test starting point, not field-proven code. pH, EC, leaf-wetness,
> rain-gauge, light and RS485/NPK drivers are stubbed TODOs that return
> "not fitted" — they never emit placeholder values. No physical sensor
> testing is required right now: use the sensor simulator
> (`tools/sensor-simulator/`) to exercise the full data flow locally.

## Files

| File | Purpose |
|---|---|
| `chiya_sathi_node.ino` | Main sketch (sensors, MQTT, buffer, reconnect) |
| `config.h.example` | Template — copy to `config.h`, fill in, **never commit `config.h`** |

## Libraries (Arduino IDE Library Manager)

- **PubSubClient** (Nick O'Leary) — if payloads truncate, raise
  `MQTT_MAX_PACKET_SIZE` to ≥1024 in the library or build flags.
- **OneWire**, **DallasTemperature** — DS18B20.
- **Adafruit SHT31 Library** (+ Adafruit BusIO dependency).
- **ArduinoJson** v7.
- Board package: **esp32 by Espressif Systems**; board "ESP32 Dev Module"
  or "ESP32S3 Dev Module".

## Wiring (initial prototype)

| Sensor | ESP32 pin | Notes |
|---|---|---|
| Capacitive soil moisture (analog out) | GPIO34 (ADC1) | Power 3.3 V. **ADC1 only** — ADC2 conflicts with Wi-Fi. Never feed 5 V into an ESP32 GPIO. |
| DS18B20 data (yellow) | GPIO4 | 4.7 kΩ pull-up from data to **3.3 V**. Red=3.3 V, black=GND. |
| SHT31 SDA / SCL | GPIO21 / GPIO22 | I2C address 0x44. Vented radiation shield outdoors. |
| Leaf wetness (optional, TODO) | GPIO35 (ADC1) | Driver not yet implemented. |
| Rain gauge (optional, TODO) | GPIO27 | Reed-switch pulse input; needs debounce + pour-test calibration. |
| RS485 MAX485 RO/DI/DE-RE (optional, TODO) | GPIO16 / 17 / 5 | Probe itself often needs 12–24 V on a **separate supply**; surge protection on long cables. |

Common ground between sensor supplies and ESP32 is required; keep analog
runs short, use waterproof connectors/cable glands (IP65/IP67 enclosure),
drip loops, and lightning/surge protection for field installs. Solar +
battery sizing must be calculated from measured load and local conditions —
do not guess panel/battery size.

## Provisioning (per device)

1. In the Chiya Sathi platform, register the device against its farm/plot.
   The platform shows the device secret **once**; only its hash is stored.
2. `cp config.h.example config.h` and fill in Wi-Fi, broker host, farm/plot/
   device UUIDs, MQTT username/password, and the broker CA certificate.
3. Add `config.h` to `.gitignore` (verify before committing anything).
4. Flash (below), open Serial Monitor at 115200 baud, confirm Wi-Fi + MQTT
   connect, status topic shows `online`, and telemetry appears in the
   dashboard with correct units/timestamps.
5. Revocation: if a device is lost/compromised, revoke it in the platform
   and remove its broker credential/ACL entry — other devices are unaffected
   because credentials are per-device.

## Calibration

- **Soil moisture:** with the probe in dry air/dry soil note the raw ADC
  (Serial debug / temporary sketch), then in saturated soil of the same type;
  set `MOISTURE_ADC_DRY` / `MOISTURE_ADC_WET` in `config.h`. The resulting
  percentage is a **relative index for that soil**, not laboratory volumetric
  water content. Re-check after soil disturbance; record calibration in the
  platform and bump `CALIBRATION_VERSION`.
- **DS18B20 / SHT31:** factory calibrated; sanity-check (ice water / reference
  hygrometer) and log the check.
- **pH (when fitted):** calibrate with pH 4/7/10 buffers, temperature
  compensation, store electrode in storage solution. **Not lab-grade.**
- **EC (when fitted):** calibrate with standard solution; record whether the
  method is bulk-soil or soil-water extract — they are not interchangeable.
- **RS485 NPK (when fitted):** values are model estimates. Validate against
  accredited laboratory soil tests per soil type before any fertiliser or
  suitability decision. See `docs/iot/hardware-compatibility.md`.

## Flashing

Arduino IDE: select board + port, open `chiya_sathi_node.ino` (keep
`config.h` beside it), Upload. First boot formats LittleFS if needed,
resumes the persisted sequence number from NVS, syncs time via NTP, connects
MQTT with a retained Last Will (`offline`/`lwt`), publishes retained
`online` status, replays any buffered telemetry oldest-first, then sends on
`TELEMETRY_INTERVAL_S` with heartbeat on `HEARTBEAT_INTERVAL_S`.

Offline behaviour: failed publishes are appended to a LittleFS ring buffer
(256 KB cap, drop-oldest with a visible sequence gap) and replayed on
reconnect; server dedups by `(device_id, sequence)`. Reconnect uses
exponential backoff with jitter (cap 5 min).

## Local development without hardware

You do not need this firmware to test the platform locally. Run the API,
then either:

- `python tools/sensor-simulator/simulator.py --once` (CLI simulator), or
- open `tools/sensor-simulator/index.html` in a browser (simulator website).

Both send clearly-labelled simulated telemetry (`is_simulated=true` device)
through the same ingestion path. See `docs/iot/simulator-guide.md`.
For a local plaintext Mosquitto broker (development only), set
`MQTT_USE_TLS 0`, `MQTT_PORT 1883`, and point `MQTT_HOST` at your laptop —
never expose that broker to the internet.
