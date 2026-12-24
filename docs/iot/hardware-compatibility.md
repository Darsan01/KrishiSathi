# IoT Hardware Compatibility

Initial target: ESP32-based field node for tea plots in Ilam, Jhapa, Panchthar,
Dhankuta and similar areas, solar-powered, Wi-Fi first with LoRaWAN/4G options
for remote plots. **No physical hardware has been tested yet** — this document is
a design/compatibility reference, and firmware in `firmware/esp32/` is untested
on real devices. **Costs are not listed**: prices vary by supplier and must be
verified locally in Nepal before budgeting; do not quote invented figures.

> **Accuracy warning (read first):** inexpensive combined NPK/pH/EC probes —
> especially RS485 "7-in-1" soil probes — are **not laboratory-grade**. Their
> N/P/K outputs are typically inferred from EC/moisture models, drift with soil
> type and salinity, and must be validated against accredited laboratory soil
> tests before any fertiliser or suitability decision. The platform stores sensor
> values with calibration + data-quality metadata and never equates them with lab
> results. Soil pH/EC probes need proper signal conditioning, temperature
> compensation and regular calibration with buffer/standard solutions.

| Component | Measurement | Interface | Voltage | ESP32 compatibility | Calibration | Limitations | Installation | Maintenance |
|---|---|---|---|---|---|---|---|---|
| ESP32 DevKit / ESP32-S3 | Controller, Wi-Fi/BLE | — | 3.3 V logic, 5 V USB/VIN | Native | — | Wi-Fi power draw; ADC non-linearity; use ADC1 pins (ADC2 conflicts with Wi-Fi) | IP65/IP67 enclosure, shaded, antenna clear of metal | Firmware updates, battery checks |
| Capacitive soil moisture sensor (v1.2 type) | Volumetric soil moisture (relative) | Analog ADC | 3.3–5 V | Yes, ADC1 pin | Two-point: dry air / saturated soil per soil type; store constants in config | Relative, not absolute; soil-type and salinity dependent; avoid resistive probes (corrode) | Root zone, ~10–30 cm depth, firm soil contact, away from drip line edge | Re-check after soil disturbance; inspect cable sealing |
| DS18B20 (waterproof probe) | Soil temperature | 1-Wire | 3.0–5.5 V | Yes, GPIO + 4.7 kΩ pull-up | Factory calibrated; sanity-check in ice water | ±0.5 °C class; slow conversion (750 ms at 12-bit) | Same depth as moisture probe, shaded cable run | Inspect waterproof seal |
| SHT31 | Air temperature + relative humidity | I2C (0x44/0x45) | 2.4–5.5 V | Yes, I2C | Factory calibrated; periodic comparison vs reference | Condensation/saturation drift; needs vented radiation shield | ~1.5–2 m height, shaded, ventilated shield, above canopy | Clean/replace filter cap; check for insect nests |
| Soil pH probe + conditioning board | Soil pH | Analog (conditioned) / RS485 variants | Board-dependent (often 5 V) | Via ADC or RS485; isolate from ESP32 ground noise | pH 4/7/10 buffers before deployment and regularly; temperature compensation | **Not lab-grade**; glass electrode dries out, drifts, needs storage solution; soil pH needs slurry method for comparability | Consistent depth (~15–30 cm), moist soil contact; not for continuous burial unless rated | Buffer calibration, electrode cleaning/storage — highest-maintenance sensor |
| EC sensor + interface | Electrical conductivity / salinity | Analog/RS485, AC excitation | Board-dependent | Via ADC/RS485 with isolation | Standard solution (e.g. 1413 µS/cm) | Polarisation with DC; temperature dependent; **not lab-grade** in cheap probes | Root zone, good soil contact | Clean electrodes, recalibrate with standard |
| Leaf wetness sensor | Leaf surface wetness (disease-risk input) | Analog/ digital | 3.3–5 V | Yes, ADC | Dry/wet threshold per installation | Proxy only — indicates wetness duration, not disease | Canopy height/angle matching tea leaves, unshaded | Clean surface; algae/dust skew readings |
| Rain gauge (tipping bucket) | Rainfall mm | Pulse (reed switch, interrupt) | Passive | Yes, GPIO interrupt + debounce | Known-volume pour test (mm per tip) | Clogging, wind under-catch, insect nests | Level, open sky, away from roof/tree drip | Clear funnel regularly, especially pre-monsoon |
| Light sensor (BH1750 / TSL2591 type) | Light intensity (lux) | I2C | 3.3–5 V | Yes, I2C | Factory; compare vs reference if used quantitatively | Lux ≠ PAR for agronomy; soiling | Horizontal, unshaded, above canopy | Clean diffuser |
| RS485 Modbus multi-parameter soil probe (NPK/pH/EC/moisture/temp) | Moisture, temp, EC, pH, N, P, K (inferred) | RS485 Modbus RTU via MAX485 transceiver | Often 12–24 V DC — needs separate supply/regulation | Yes with transceiver + level care; separate power rail | Per-manufacturer + **mandatory lab cross-validation** per soil type | **NPK values are model estimates, not lab analysis**; vendor accuracy claims often unverified; higher power draw | Root zone depth per manual, firm contact, surge protection on long cable | Lab re-validation seasonally; connector corrosion checks |
| Solar panel + charge controller + Li-ion/LiFePO4 battery | Power | — | Panel/controller matched to battery | Via regulated 5 V/3.3 V rails | — | Monsoon cloud cover; theft; battery ageing | Panel tilted, unshaded, secure mount | Battery health, panel cleaning |
| LoRa/LoRaWAN module + gateway (option) | Long-range telemetry | SPI (node) / Ethernet/Wi-Fi (gateway) | 3.3 V module | Yes (e.g. SX127x/SX126x) | — | Duty-cycle/payload limits; gateway needs power + backhaul | Gateway elevated with line-of-sight to plots | Gateway uptime monitoring |
| 4G modem (option) | Cellular backhaul | UART | Board-dependent, peak current high | Yes with adequate supply | — | SIM/data cost, coverage in hills, power peaks | Antenna outside enclosure | SIM balance/expiry |

## Design rules

- Every reading carries unit, timestamp, device id, calibration state and a
  data-quality flag; estimated/inferred values are labelled as such.
- Sensor set is extensible: new sensor = new metric name in the telemetry
  payload (see `mqtt-topics.md`), no schema rewrite.
- Power budget must be measured on real hardware before deployment claims;
  deep-sleep duty cycling is assumed but **unverified**.
- Surge/lightning protection and waterproof connectors (IP65/IP67) are required
  for field deployment in monsoon conditions.

## Current status

Firmware code exists in `firmware/esp32/` (moisture, DS18B20, SHT31 drivers;
pH/EC/leaf-wetness/rain/light/RS485 stubbed as TODO) but has **not** been
compiled, flashed, or tested on physical hardware. Local flow testing uses
the simulator in `tools/sensor-simulator/` with `is_simulated=true` data.
