/*
 * Chiya Sathi sensor simulator (browser) — SIMULATED DATA ONLY.
 * Sends telemetry to POST /api/v1/iot/telemetry with X-Device-Id /
 * X-Device-Secret, exactly like the Python simulator and the ESP32
 * firmware payload contract. The device must be registered with
 * is_simulated=true so readings are labelled simulated in the platform.
 * The device secret is kept in memory for this tab only — never stored.
 */
"use strict";

const $ = (id) => document.getElementById(id);
let timer = null;
let sequence = Math.floor(Date.now() / 1000); // avoids dedup collisions on restart
const moistureHistory = [];

// Slow random-walk state, plausible eastern-Nepal tea-plot values.
const state = {
  soil_moisture: 34, soil_temperature: 21.5, soil_ph: 4.9, ec: 0.42,
  air_temperature: 24, humidity: 76, leaf_wetness: 35, tick: 0,
};

function walk(value, step, low, high) {
  value += (Math.random() * 2 - 1) * step;
  value += ((low + high) / 2 - value) * 0.004;
  return Math.max(low, Math.min(high, value));
}

function nextReadings() {
  state.tick += 1;
  const raining = Math.random() < 0.12;
  const rainfall = raining ? +(Math.random() * 3.8 + 0.2).toFixed(2) : 0;
  const diurnal = Math.sin(state.tick / 24) * 2.5;

  state.air_temperature = walk(24 + diurnal, 0.5, 12, 34);
  state.humidity = walk(state.humidity + (raining ? 6 : -0.4), 2.2, 45, 98);
  state.soil_moisture = walk(state.soil_moisture + (raining ? 2.5 : -0.15), 1.2, 12, 58);
  state.soil_temperature = walk(
    state.soil_temperature + (state.air_temperature - state.soil_temperature) * 0.03,
    0.3, 10, 32);
  state.soil_ph = walk(state.soil_ph, 0.04, 4.2, 5.8);
  state.ec = walk(state.ec, 0.06, 0.05, 2.5);
  state.leaf_wetness = walk(state.leaf_wetness + (raining ? 18 : -3), 4.5, 0, 100);

  const r = (metric, value, unit) => ({ metric, value: +value.toFixed(2), unit });
  return [
    r("soil_moisture", state.soil_moisture, "%"),
    r("soil_temperature", state.soil_temperature, "C"),
    r("soil_ph", state.soil_ph, "pH"),
    r("ec", state.ec, "mS/cm"),
    r("air_temperature", state.air_temperature, "C"),
    r("humidity", state.humidity, "%"),
    r("rainfall", rainfall, "mm"),
    r("leaf_wetness", state.leaf_wetness, "%"),
  ];
}

function logLine(text) {
  const log = $("log");
  const time = new Date().toLocaleTimeString();
  log.textContent += `[${time}] ${text}\n`;
  log.scrollTop = log.scrollHeight;
}

function renderCards(readings) {
  $("cards").innerHTML = readings.map((r) =>
    `<div class="card"><small>${r.metric} (simulated)</small>` +
    `<b>${r.value}</b> ${r.unit}</div>`).join("");
  const moisture = readings.find((r) => r.metric === "soil_moisture");
  if (moisture) {
    moistureHistory.push(moisture.value);
    if (moistureHistory.length > 60) moistureHistory.shift();
    drawChart();
  }
}

function drawChart() {
  const canvas = $("chart");
  const ctx = canvas.getContext("2d");
  const w = canvas.width, h = canvas.height, pad = 18;
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = "#e6ebe7";
  for (let i = 1; i < 4; i++) {
    const y = pad + ((h - pad * 2) * i) / 4;
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(w - pad, y); ctx.stroke();
  }
  if (moistureHistory.length < 2) return;
  const min = Math.min(...moistureHistory) - 2;
  const max = Math.max(...moistureHistory) + 2;
  ctx.beginPath();
  moistureHistory.forEach((v, i) => {
    const x = pad + (i * (w - pad * 2)) / (moistureHistory.length - 1);
    const y = h - pad - ((v - min) * (h - pad * 2)) / (max - min);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = "#238b43"; ctx.lineWidth = 2.5; ctx.stroke();
}

async function sendOnce() {
  const apiUrl = $("apiUrl").value.trim().replace(/\/$/, "");
  const deviceId = $("deviceId").value.trim();
  const deviceSecret = $("deviceSecret").value;
  if (!deviceId || !deviceSecret) {
    logLine("ERROR: enter the simulated device ID and secret first " +
            "(register a device with is_simulated=true, or run simulator.py --once).");
    $("status").textContent = "Missing device ID/secret.";
    return false;
  }
  const readings = nextReadings();
  const payload = {
    sequence: sequence,
    recorded_at: new Date().toISOString(),
    quality: "good",
    is_simulated: true,
    readings: readings,
  };
  try {
    const resp = await fetch(`${apiUrl}/api/v1/iot/telemetry`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Device-Id": deviceId,
        "X-Device-Secret": deviceSecret,
      },
      body: JSON.stringify(payload),
    });
    const summary = readings.map((r) => `${r.metric}=${r.value}${r.unit}`).join(", ");
    if (resp.ok) {
      logLine(`[SIMULATED] seq=${sequence} accepted (${resp.status}): ${summary}`);
      $("status").textContent =
        `Sending simulated readings… last accepted seq ${sequence} at ${new Date().toLocaleTimeString()}`;
      renderCards(readings);
      sequence += 1;
      return true;
    }
    const body = (await resp.text()).slice(0, 300);
    logLine(`[SIMULATED] seq=${sequence} REJECTED (${resp.status}): ${body}`);
    $("status").textContent = `API rejected the payload (${resp.status}). See log.`;
    sequence += 1; // do not reuse a sequence the server may have recorded
    return false;
  } catch (err) {
    logLine(`[SIMULATED] network error reaching ${apiUrl}: ${err.message}. ` +
            "Is the API running? Check CORS allows this page's origin.");
    $("status").textContent = "Cannot reach the API. See log.";
    return false;
  }
}

function start() {
  const seconds = Math.max(1, Number($("interval").value) || 5);
  $("startBtn").disabled = true;
  $("stopBtn").disabled = false;
  logLine(`SIMULATED stream started (every ${seconds}s). Data is not physical.`);
  sendOnce();
  timer = setInterval(sendOnce, seconds * 1000);
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  $("startBtn").disabled = false;
  $("stopBtn").disabled = true;
  $("status").textContent = "Stopped.";
  logLine("SIMULATED stream stopped.");
}

$("startBtn").addEventListener("click", start);
$("stopBtn").addEventListener("click", stop);
$("onceBtn").addEventListener("click", sendOnce);
logLine("Sensor simulator ready. All readings are SIMULATED development data.");
