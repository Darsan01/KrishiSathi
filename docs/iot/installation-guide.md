# IoT Field Installation Guide (ESP32 Tea Plot Node)

Status: **procedure written, not yet field-tested** — no physical node has been
installed. Validate every step on the bench, then in one pilot plot, before
wider rollout.

## Before going to the field

1. Register the device in the platform (farm + plot), generate its credential,
   and flash firmware with its `config.h` (see `firmware/esp32/README.md`).
2. Bench-test: device connects over TLS, telemetry appears in the dashboard with
   correct units/timestamps, unplugging it flips status to offline (LWT), and
   buffered readings replay after a Wi-Fi outage.
3. Calibrate: capacitive moisture (dry/saturated points for that soil), pH/EC
   with buffer/standard solutions if fitted, rain gauge pour test.
4. Charge battery fully; check solar charging; seal enclosure (IP65/IP67),
   cable glands tight, desiccant inside.

## Site selection

- Representative spot in the plot: typical soil/canopy, not a path edge, drain
  line or unusually shaded corner; record GPS + photos in the farm record.
- Solar panel unshaded through the day; node reachable for maintenance but
  secured against livestock/theft; above expected waterlogging level.

## Installing sensors

| Sensor | Placement |
|---|---|
| Soil moisture + DS18B20 | Root zone ~10–30 cm depth, firm soil contact, no air pockets; backfill in layers |
| pH/EC or RS485 probe | Per manufacturer depth (typically ~15–30 cm), moist contact; note calibration date in platform |
| SHT31 (air temp/humidity) | ~1.5–2 m, vented radiation shield, above canopy, shaded |
| Leaf wetness | Canopy height and angle, unshaded |
| Rain gauge | Level, open sky, clear of roof/tree drip |
| Light sensor | Horizontal, unshaded, above canopy |

Route cables with drip loops, protect from tools/animals, avoid tension on seals.
Take a baseline laboratory soil sample from the same spot — sensor values are
validated against it, not the other way round.

## Commissioning checklist

- [ ] Status topic shows online; heartbeat interval as configured
- [ ] Each metric plausible vs handheld/reference check; units correct
- [ ] Dashboard shows live values; disconnect test shows offline + "last known"
- [ ] Sequence numbers increasing; no duplicate rows after reconnect replay
- [ ] Battery voltage + solar charging visible; enclosure sealed; photos/GPS saved
- [ ] Farmer shown: what the node measures, what it does **not** prove (NPK/pH
      estimates ≠ lab results), who to contact if it is damaged

## Maintenance rhythm

Monthly: clean rain funnel/light diffuser/leaf-wetness surface, check enclosure
seals and battery. Seasonally: recalibrate pH/EC, re-validate probe NPK against
a fresh lab sample, inspect cables/connectors for corrosion, pre-monsoon
drainage and mounting check. Log every maintenance/calibration event in the
platform so data-quality flags stay truthful.

## Local testing without hardware

No physical sensor testing is required at this stage. Exercise the full
flow locally with `tools/sensor-simulator/` (Python CLI or browser page)
against the API; see `docs/iot/simulator-guide.md`. Simulated readings are
flagged `is_simulated=true` and must be labelled as such in every dashboard.
