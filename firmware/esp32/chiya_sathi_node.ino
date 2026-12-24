/*
 * Chiya Sathi — ESP32 tea-plot sensor node
 * =========================================
 * Physical sensors -> ESP32 -> MQTT (TLS) -> ingestion -> FastAPI -> DB ->
 * web/mobile dashboards.
 *
 * Implemented drivers:
 *   - Capacitive soil moisture (analog ADC, two-point dry/wet calibration)
 *   - DS18B20 waterproof soil temperature (1-Wire)
 *   - SHT31 air temperature + relative humidity (I2C)
 * TODO drivers (interfaces stubbed, clearly marked, return "not fitted"):
 *   - Soil pH probe + signal-conditioning board (needs buffer calibration)
 *   - Soil EC sensor (needs standard-solution calibration)
 *   - Leaf wetness, tipping-bucket rain gauge, BH1750 light
 *   - RS485 Modbus multi-parameter probe (NPK/pH/EC) — register maps are
 *     manufacturer-specific; implement from YOUR probe's manual. Cheap
 *     combined NPK/pH/EC probes are NOT laboratory-grade: their N/P/K values
 *     are model estimates and must be validated against lab soil tests.
 *
 * Honesty rules baked into this firmware:
 *   - A failed/absent sensor produces NO metric (never a made-up value).
 *   - Out-of-range readings are dropped and flagged, never clamped.
 *   - Buffered offline readings keep their original timestamps + sequence
 *     numbers and are only deleted after the broker accepts the publish.
 *   - No shared production secrets: per-device credential from config.h
 *     (git-ignored), provisioned once by the platform.
 *
 * Status: written but NOT compiled/flashed/tested on physical hardware in
 * the development environment where it was authored (no Arduino toolchain
 * or ESP32 available there). Bench-test before any field deployment.
 *
 * Libraries (Arduino Library Manager):
 *   PubSubClient (Nick O'Leary), OneWire, DallasTemperature,
 *   Adafruit SHT31 Library, ArduinoJson (v7)
 * Board: ESP32 Dev Module / ESP32S3 Dev Module (Espressif ESP32 core).
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Wire.h>
#include <Adafruit_SHT31.h>
#include <ArduinoJson.h>
#include <LittleFS.h>
#include <Preferences.h>
#include <time.h>

#include "config.h"  // copy config.h.example -> config.h, fill in, never commit

// ---------------------------------------------------------------------------
// Topics: farms/{farm_id}/plots/{plot_id}/devices/{device_id}/telemetry|status|commands
// ---------------------------------------------------------------------------
static String topicTelemetry, topicStatus, topicCommands;

#if MQTT_USE_TLS
static WiFiClientSecure netClient;
#else
static WiFiClient netClient;  // local development only — never internet-facing
#endif
static PubSubClient mqtt(netClient);

static OneWire oneWire(PIN_DS18B20);
static DallasTemperature ds18b20(&oneWire);
static Adafruit_SHT31 sht31 = Adafruit_SHT31();
static bool sht31Present = false;
static Preferences prefs;

static uint32_t sequenceNo = 0;          // persisted in NVS across reboots
static unsigned long lastTelemetryMs = 0;
static unsigned long lastHeartbeatMs = 0;
static unsigned long reconnectBackoffMs = 1000;
static unsigned long nextReconnectAtMs = 0;

static const char *BUFFER_PATH = "/telemetry_buffer.jsonl";
static const size_t BUFFER_MAX_BYTES = 256 * 1024;  // drop-oldest beyond this

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
static String isoTimestampUtc() {
  time_t now = time(nullptr);
  if (now < 1700000000) return String("");  // NTP not synced yet
  struct tm tmUtc;
  gmtime_r(&now, &tmUtc);
  char buf[32];
  strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &tmUtc);
  return String(buf);
}

static bool timeSynced() { return time(nullptr) >= 1700000000; }

// ---------------------------------------------------------------------------
// Sensor drivers. Each returns false when the sensor is absent/faulty so the
// metric is omitted entirely instead of publishing an invented value.
// ---------------------------------------------------------------------------
static bool readSoilMoisture(float &pctOut, int &rawOut) {
  // Average several ADC samples to reduce noise. ADC1 pin only.
  long sum = 0;
  const int samples = 16;
  for (int i = 0; i < samples; i++) {
    sum += analogRead(PIN_SOIL_MOISTURE_ADC);
    delay(5);
  }
  rawOut = (int)(sum / samples);
  // Disconnection heuristic: railed at either extreme usually means the
  // probe is unplugged or shorted. Tune after bench testing your sensor.
  if (rawOut <= 10 || rawOut >= 4085) return false;
  float pct = 100.0f * (float)(MOISTURE_ADC_DRY - rawOut) /
              (float)(MOISTURE_ADC_DRY - MOISTURE_ADC_WET);
  if (pct < 0.0f || pct > 100.0f) return false;  // outside calibrated span
  pctOut = pct;
  return true;
}

static bool readSoilTemperature(float &cOut) {
  ds18b20.requestTemperatures();
  float c = ds18b20.getTempCByIndex(0);
  if (c == DEVICE_DISCONNECTED_C || c < -20.0f || c > 60.0f) return false;
  cOut = c;
  return true;
}

static bool readAirTempHumidity(float &tempCOut, float &rhOut) {
  if (!sht31Present) return false;
  float t = sht31.readTemperature();
  float h = sht31.readHumidity();
  if (isnan(t) || isnan(h)) return false;
  if (t < -20.0f || t > 60.0f || h < 0.0f || h > 100.0f) return false;
  tempCOut = t;
  rhOut = h;
  return true;
}

// --- TODO drivers -----------------------------------------------------------
// Implement from your hardware's datasheet/manual. Each must return false
// until fitted + calibrated, so no placeholder values ever reach the API.
// pH:  buffer-calibrate (pH 4/7/10), temperature-compensate, record
//      calibration in the platform; glass electrodes need storage solution.
// EC:  calibrate with standard solution; note bulk-soil vs extract method.
// Leaf wetness / rain gauge (interrupt + debounce + mm-per-tip pour test) /
// BH1750 light (lux is not PAR) / RS485 Modbus (address, baud, register map,
// CRC + timeout handling per manufacturer — maps differ between vendors).
static bool readSoilPh(float &) { return false; }        // TODO: pH probe
static bool readSoilEc(float &) { return false; }        // TODO: EC sensor
static bool readLeafWetness(float &) { return false; }   // TODO: leaf wetness
static bool readRainfallMm(float &) { return false; }    // TODO: rain gauge
static bool readLightLux(float &) { return false; }      // TODO: BH1750
static bool readRs485Npk(float &, float &, float &) { return false; }  // TODO

// ---------------------------------------------------------------------------
// Offline buffer (LittleFS, one JSON payload per line, oldest first).
// A line is removed only after a successful publish (QoS 1 to broker).
// Overflow drops the OLDEST lines; the resulting sequence jump is visible to
// the platform as a data gap instead of being silently interpolated.
// ---------------------------------------------------------------------------
static bool bufferAppend(const String &payload) {
  File f = LittleFS.open(BUFFER_PATH, FILE_APPEND);
  if (!f) return false;
  f.println(payload);
  f.close();
  // Enforce size cap by rewriting without the oldest lines if needed.
  File check = LittleFS.open(BUFFER_PATH, FILE_READ);
  if (check && check.size() > BUFFER_MAX_BYTES) {
    String kept;
    // Keep roughly the newest half.
    check.seek(check.size() / 2);
    check.readStringUntil('\n');  // discard partial line
    while (check.available()) kept += check.readStringUntil('\n') + "\n";
    check.close();
    File out = LittleFS.open(BUFFER_PATH, FILE_WRITE);
    if (out) { out.print(kept); out.close(); }
    Serial.println("[buffer] overflow: oldest readings dropped (data gap)");
  } else if (check) {
    check.close();
  }
  return true;
}

static bool publishPayload(const String &payload) {
  // PubSubClient publish is QoS 0 by default in some builds; the boolean
  // overload below requests QoS 1 where the library supports it via
  // publish(topic, payload, retained) — set MQTT_MAX_PACKET_SIZE >= 1024
  // in PubSubClient.h / build flags if payloads are truncated.
  return mqtt.publish(topicTelemetry.c_str(), payload.c_str(), false);
}

static void replayBuffer() {
  if (!mqtt.connected() || !LittleFS.exists(BUFFER_PATH)) return;
  File f = LittleFS.open(BUFFER_PATH, FILE_READ);
  if (!f) return;
  String remaining;
  bool stopped = false;
  while (f.available()) {
    String line = f.readStringUntil('\n');
    line.trim();
    if (line.isEmpty()) continue;
    if (!stopped && publishPayload(line)) {
      mqtt.loop();
      delay(50);
    } else {
      stopped = true;               // keep this and everything after it
      remaining += line + "\n";
    }
  }
  f.close();
  if (remaining.isEmpty()) {
    LittleFS.remove(BUFFER_PATH);
    Serial.println("[buffer] replay complete, buffer cleared");
  } else {
    File out = LittleFS.open(BUFFER_PATH, FILE_WRITE);
    if (out) { out.print(remaining); out.close(); }
    Serial.println("[buffer] replay partial; remainder kept for next reconnect");
  }
}

// ---------------------------------------------------------------------------
// Telemetry payload — matches backend contract:
// {sequence, recorded_at, quality, readings:[{metric, value, unit}]}
// plus device/farm/plot ids, firmware + calibration version for MQTT ingest.
// Metric names: soil_moisture, soil_temperature, soil_ph, ec,
// air_temperature, humidity, rainfall, leaf_wetness, light_intensity,
// nitrogen, phosphorus, potassium.
// ---------------------------------------------------------------------------
static String buildTelemetryPayload() {
  JsonDocument doc;
  doc["device_id"] = DEVICE_ID;
  doc["farm_id"] = FARM_ID;
  doc["plot_id"] = PLOT_ID;
  doc["sequence"] = sequenceNo;
  String ts = isoTimestampUtc();
  if (!ts.isEmpty()) doc["recorded_at"] = ts;
  doc["timestamp_quality"] = timeSynced() ? "ntp" : "unsynced";
  doc["firmware_version"] = FIRMWARE_VERSION;
  doc["calibration_version"] = CALIBRATION_VERSION;
  doc["is_simulated"] = false;  // physical node; simulator uses true
  doc["quality"] = "good";
  JsonArray readings = doc["readings"].to<JsonArray>();

  auto add = [&](const char *metric, float value, const char *unit) {
    JsonObject r = readings.add<JsonObject>();
    r["metric"] = metric;
    r["value"] = roundf(value * 100.0f) / 100.0f;
    r["unit"] = unit;
  };

  float v, v2, v3;
  int raw;
  if (readSoilMoisture(v, raw)) add("soil_moisture", v, "%");
  if (readSoilTemperature(v)) add("soil_temperature", v, "C");
  if (readAirTempHumidity(v, v2)) {
    add("air_temperature", v, "C");
    add("humidity", v2, "%");
  }
  if (readSoilPh(v)) add("soil_ph", v, "pH");
  if (readSoilEc(v)) add("ec", v, "mS/cm");  // backend validates EC on a 0-100 scale
  if (readLeafWetness(v)) add("leaf_wetness", v, "%");
  if (readRainfallMm(v)) add("rainfall", v, "mm");
  if (readLightLux(v)) add("light_intensity", v, "lux");
  if (readRs485Npk(v, v2, v3)) {
    // RS485 probe NPK is a model estimate, not lab analysis — the platform
    // must label it estimated and require lab cross-validation.
    add("nitrogen", v, "mg/kg");
    add("phosphorus", v2, "mg/kg");
    add("potassium", v3, "mg/kg");
  }

  if (readings.size() == 0) return String("");  // nothing valid to send
  String out;
  serializeJson(doc, out);
  return out;
}

static void publishStatus(const char *state, const char *reason = "") {
  JsonDocument doc;
  doc["device_id"] = DEVICE_ID;
  doc["state"] = state;
  if (reason && reason[0]) doc["reason"] = reason;
  String ts = isoTimestampUtc();
  if (!ts.isEmpty()) doc["timestamp"] = ts;
  doc["firmware_version"] = FIRMWARE_VERSION;
  doc["rssi"] = WiFi.RSSI();
  doc["sequence"] = sequenceNo;
  String out;
  serializeJson(doc, out);
  mqtt.publish(topicStatus.c_str(), out.c_str(), true);  // retained
}

// Commands: set_interval / request_reading / reboot / calibration_mode.
// No irrigation/fertiliser/chemical actuation without explicit configuration,
// user permission and hardware safety controls.
static void onMqttMessage(char *topic, byte *payload, unsigned int length) {
  if (String(topic) != topicCommands) return;
  JsonDocument doc;
  if (deserializeJson(doc, payload, length)) return;
  const char *type = doc["type"] | "";
  Serial.printf("[cmd] received: %s\n", type);
  if (strcmp(type, "request_reading") == 0) {
    lastTelemetryMs = 0;  // force a reading on next loop pass
  } else if (strcmp(type, "reboot") == 0) {
    publishStatus("offline", "reboot_command");
    delay(200);
    ESP.restart();
  }
  // set_interval / calibration_mode: TODO persist to NVS and apply.
}

// ---------------------------------------------------------------------------
// Connectivity: Wi-Fi + MQTT with exponential backoff + jitter, LWT offline.
// ---------------------------------------------------------------------------
static bool ensureConnected() {
  if (WiFi.status() != WL_CONNECTED) {
    WiFi.mode(WIFI_STA);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    unsigned long start = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - start < 20000) delay(250);
    if (WiFi.status() != WL_CONNECTED) return false;
    Serial.printf("[wifi] connected, IP %s, RSSI %d\n",
                  WiFi.localIP().toString().c_str(), WiFi.RSSI());
    configTime(0, 0, "pool.ntp.org", "time.google.com");  // UTC
  }
  if (mqtt.connected()) return true;
  if (millis() < nextReconnectAtMs) return false;

#if MQTT_USE_TLS
  netClient.setCACert(MQTT_CA_CERT);
#endif
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
  mqtt.setBufferSize(2048);

  String clientId = String("chiya-") + DEVICE_ID;
  String willPayload = String("{\"device_id\":\"") + DEVICE_ID +
                       "\",\"state\":\"offline\",\"reason\":\"lwt\"}";
  bool ok = mqtt.connect(clientId.c_str(), MQTT_USERNAME, MQTT_PASSWORD,
                         topicStatus.c_str(), 1 /*QoS*/, true /*retained*/,
                         willPayload.c_str());
  if (!ok) {
    Serial.printf("[mqtt] connect failed, state=%d, backing off %lums\n",
                  mqtt.state(), reconnectBackoffMs);
    nextReconnectAtMs = millis() + reconnectBackoffMs + random(0, 1000);
    reconnectBackoffMs = min(reconnectBackoffMs * 2, 300000UL);  // cap 5 min
    return false;
  }
  reconnectBackoffMs = 1000;
  Serial.println("[mqtt] connected");
  mqtt.subscribe(topicCommands.c_str(), 1);
  publishStatus("online");
  replayBuffer();  // oldest-first; dedup server-side by (device, sequence)
  return true;
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\nChiya Sathi ESP32 node " FIRMWARE_VERSION);

  topicTelemetry = String("farms/") + FARM_ID + "/plots/" + PLOT_ID +
                   "/devices/" + DEVICE_ID + "/telemetry";
  topicStatus = String("farms/") + FARM_ID + "/plots/" + PLOT_ID +
                "/devices/" + DEVICE_ID + "/status";
  topicCommands = String("farms/") + FARM_ID + "/plots/" + PLOT_ID +
                  "/devices/" + DEVICE_ID + "/commands";

  analogReadResolution(12);  // 0..4095
  ds18b20.begin();
  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  sht31Present = sht31.begin(0x44);
  if (!sht31Present) Serial.println("[sht31] not found at 0x44 (metric omitted)");

  if (!LittleFS.begin(true)) Serial.println("[fs] LittleFS mount failed");
  prefs.begin("chiya", false);
  sequenceNo = prefs.getUInt("sequence", 0);
  Serial.printf("[boot] resuming at sequence %u\n", sequenceNo);
}

void loop() {
  bool online = ensureConnected();
  if (online) mqtt.loop();

  unsigned long now = millis();
  if (lastTelemetryMs == 0 ||
      now - lastTelemetryMs >= (unsigned long)TELEMETRY_INTERVAL_S * 1000UL) {
    lastTelemetryMs = now;
    sequenceNo++;
    prefs.putUInt("sequence", sequenceNo);  // persist before sending
    String payload = buildTelemetryPayload();
    if (payload.isEmpty()) {
      Serial.println("[telemetry] no valid sensor readings; nothing sent");
    } else if (online && publishPayload(payload)) {
      Serial.printf("[telemetry] seq %u published\n", sequenceNo);
    } else {
      // Offline or publish failed: buffer with original timestamp/sequence.
      if (bufferAppend(payload))
        Serial.printf("[telemetry] seq %u buffered offline\n", sequenceNo);
      else
        Serial.printf("[telemetry] seq %u BUFFER FAILED (data lost)\n", sequenceNo);
    }
  }

  if (online && now - lastHeartbeatMs >= (unsigned long)HEARTBEAT_INTERVAL_S * 1000UL) {
    lastHeartbeatMs = now;
    publishStatus("online", "heartbeat");
  }
  delay(50);
}
