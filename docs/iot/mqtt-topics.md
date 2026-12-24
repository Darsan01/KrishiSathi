# MQTT Topics, Payload & Device Contract

Broker: Eclipse Mosquitto (dev) / EMQX (option). Production: **TLS on 8883**,
per-device credentials, topic ACLs. Plaintext 1883 is development-only and must
never be exposed to the internet. MQTT credentials/device secrets are never
shipped in web/mobile frontends.

## Topic structure

```
farms/{farm_id}/plots/{plot_id}/devices/{device_id}/telemetry   device -> platform (publish)
farms/{farm_id}/plots/{plot_id}/devices/{device_id}/status      device -> platform (publish, retained heartbeat/LWT)
farms/{farm_id}/plots/{plot_id}/devices/{device_id}/commands    platform -> device (subscribe)
```

- IDs are UUIDs from the device registry. The ingestion service rejects any
  message whose topic IDs do not match the authenticated device's registry entry.
- QoS **1** (at-least-once) for telemetry/status/commands; duplicates are expected
  and handled by dedup (below). Retained messages only for `status`.

## Authentication & ACL

- One credential per device, generated at provisioning, stored hashed server-side,
  shown once. Revocation removes the broker credential + ACL entry and disables
  ingestion for that device (see `docs/security/threat-model.md`).
- ACL pattern (see `infrastructure/mqtt/acl.example`): a device may publish only
  to its own `telemetry`/`status` topics and subscribe only to its own
  `commands` topic. The ingestion service account may subscribe to
  `farms/+/+/+/+/+/telemetry|status` and publish commands; it has no other rights.

## Telemetry payload (JSON)

```json
{
  "device_id": "uuid",
  "farm_id": "uuid",
  "plot_id": "uuid",
  "sequence": 1042,
  "timestamp": "2026-12-22T10:15:30Z",
  "firmware_version": "0.1.0",
  "battery_v": 3.92,
  "readings": [
    {"metric": "soil_moisture", "value": 31.4, "unit": "%", "depth_cm": 20, "quality": "good"},
    {"metric": "soil_temperature", "value": 21.8, "unit": "°C", "depth_cm": 20, "quality": "good"},
    {"metric": "air_temperature", "value": 24.1, "unit": "°C", "quality": "good"},
    {"metric": "humidity", "value": 78.0, "unit": "%", "quality": "good"}
  ]
}
```

Rules:

- `timestamp` is UTC ISO-8601 from NTP-synced device clock; server also records
  `received_at`. Clock-skew beyond a configured window flags `quality:"clock_suspect"`.
- `sequence` is a monotonically increasing per-device counter persisted across
  reboots. **Dedup key: `(device_id, sequence)`** — replays after reconnect are
  stored once.
- Metric names are from a controlled vocabulary (`soil_moisture`,
  `soil_temperature`, `soil_ph`, `ec`, `nitrogen`, `phosphorus`,
  `potassium`, `air_temperature`, `humidity`, `rainfall`, `leaf_wetness`,
  `light_intensity`, `atmospheric_pressure`, `wind_speed`, `wind_direction`,
  `water_tank_level`, `battery_voltage`, …). EC is reported in mS/cm
  (backend validates the 0-100 scale; 1 mS/cm = 1000 uS/cm).
  Unknown metrics are rejected/logged, not silently stored.
- Every metric carries `unit` and `quality` (`good`, `suspect`, `calibration_due`,
  `out_of_range`, `sensor_fault`). Out-of-physical-range values are rejected as
  invalid payloads, never clamped into plausible-looking data.
- Inferred values (e.g. RS485 probe NPK) must use `quality:"estimated"`.

## Status / heartbeat / LWT

- On connect, device publishes retained `status`:
  `{"state":"online","timestamp":"…","firmware_version":"0.1.0","rssi":-67}` and
  repeats as heartbeat at a configured interval.
- **Last Will and Testament** registered at connect on the same topic:
  `{"state":"offline","reason":"lwt"}` retained, QoS 1 — broker publishes it if
  the device drops ungracefully.
- Dashboard rule: a device with no heartbeat within its expected interval is
  shown **offline**; its last readings are labelled "last known at {time}",
  never presented as live.

## Commands (platform -> device)

```json
{"command_id":"uuid","type":"set_interval","params":{"telemetry_interval_s":900},"issued_at":"2026-12-22T10:00:00Z"}
```

Allowed types initially: `set_interval`, `request_reading`, `reboot`,
`calibration_mode`. No irrigation/fertiliser/chemical actuation commands without
explicit configuration, user permission and hardware safety controls. Devices
acknowledge on `status` with the `command_id`.

## Offline buffering & reconnection

- Device buffers unsent telemetry in a LittleFS ring buffer (firmware) with
  sequence numbers intact; on reconnect it replays oldest-first, then resumes live.
- Exponential backoff with jitter on Wi-Fi/MQTT reconnect; buffer overflow drops
  oldest and reports the gap (sequence jump) so the platform can mark a data gap
  instead of interpolating silently.
- LoRaWAN/4G deployments map the same payload contract through their gateway/
  modem; transport changes must not change metric semantics.

## Ingestion pipeline

MQTT → ingestion service (auth check, topic/payload ID match, schema + range
validation, dedup) → PostgreSQL (`sensor_readings`, history never overwritten) →
API/WebSocket → web & mobile dashboards. Simulated development data, if used,
is generated by a clearly-labelled dev publisher into separate demo devices and
is never mixed with real measurements.


## HTTP ingestion path (simulator + local testing)

The same payload shape is accepted over HTTP for local development and the
sensor simulator (`tools/sensor-simulator/`, see
`docs/iot/simulator-guide.md`):

```
POST /api/v1/iot/telemetry
Headers: X-Device-Id: <device uuid>
         X-Device-Secret: <one-time device secret>
Body:    {"sequence": 1735689600, "recorded_at": "2026-12-22T10:15:30Z",
          "quality": "good", "is_simulated": true,
          "readings": [{"metric": "soil_moisture", "value": 34.1, "unit": "%"}]}
```

Simulated devices are registered with `is_simulated=true`; their readings
are labelled simulated everywhere and never mixed silently with physical
measurements. Physical ESP32 nodes publish the same `readings` contract to
their MQTT telemetry topic with `is_simulated=false`. No physical hardware
has been tested yet — firmware is written, not bench/field validated.
