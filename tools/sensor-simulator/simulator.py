#!/usr/bin/env python3
"""
Chiya Sathi sensor simulator — SIMULATED DATA ONLY.

Sends realistic, slowly-varying tea-plot telemetry through the same
ingestion path a physical ESP32 node uses:

    simulator -> POST /api/v1/iot/telemetry (X-Device-Id / X-Device-Secret)
              -> FastAPI validation + dedup -> database -> dashboards

The device it registers/uses is created with is_simulated=true, so every
reading is labelled simulated in the platform and can never be mistaken
for a physical measurement. No physical sensor testing is involved.

Usage:
    # One reading, auto-register a simulated device as the demo user:
    python simulator.py --once

    # Continuous, every 10 seconds, explicit device credentials:
    python simulator.py --interval 10 \
        --device-id <uuid> --device-secret <secret>

    # Different local API:
    python simulator.py --api-url http://localhost:8000 --once

Credentials can also come from environment variables:
    CHIYA_API_URL, CHIYA_DEVICE_ID, CHIYA_DEVICE_SECRET,
    CHIYA_EMAIL, CHIYA_PASSWORD, CHIYA_PLOT_ID
Never commit real device secrets; simulated-device secrets are for local
development only.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import random
import sys
import time
from datetime import datetime, timezone

try:
    import requests
except ImportError:  # pragma: no cover - friendly setup message
    sys.exit("Missing dependency: pip install -r requirements.txt  (requests)")

BANNER = "=" * 72 + "\n  SIMULATED SENSOR DATA — not physical measurements\n" + "=" * 72


class SimulatedPlot:
    """Slow random-walk around plausible eastern-Nepal tea-plot values.

    Values drift and respond loosely to each other (rain raises moisture
    and humidity, lowers leaf dryness) so dashboards/charts look alive,
    but this is a development fixture, not an agronomic model.
    """

    def __init__(self, rng: random.Random | None = None) -> None:
        self.rng = rng or random.Random()
        self.soil_moisture = 34.0      # %
        self.soil_temperature = 21.5   # C
        self.soil_ph = 4.9             # pH (tea prefers acidic soil)
        self.ec = 0.42                 # mS/cm (backend validates EC 0-100)
        self.air_temperature = 24.0    # C
        self.humidity = 76.0           # %
        self.leaf_wetness = 35.0       # %
        self.tick = 0

    def _walk(self, value: float, step: float, low: float, high: float) -> float:
        value += self.rng.gauss(0, step)
        # Gentle pull back toward the middle so values stay plausible.
        value += (low + high) / 2 * 0.002 - value * 0.002
        return max(low, min(high, value))

    def next_readings(self) -> list[dict]:
        self.tick += 1
        # Diurnal-ish air temperature swing + noise.
        diurnal = math.sin(self.tick / 24.0) * 2.5
        raining = self.rng.random() < 0.12
        rainfall = round(self.rng.uniform(0.2, 4.0), 2) if raining else 0.0

        self.air_temperature = self._walk(
            24.0 + diurnal + self.rng.gauss(0, 0.4), 0.25, 12.0, 34.0)
        self.humidity = self._walk(
            self.humidity + (6.0 if raining else -0.4), 1.2, 45.0, 98.0)
        self.soil_moisture = self._walk(
            self.soil_moisture + (2.5 if raining else -0.15), 0.7, 12.0, 58.0)
        self.soil_temperature = self._walk(
            self.soil_temperature + (self.air_temperature - self.soil_temperature) * 0.03,
            0.15, 10.0, 32.0)
        self.soil_ph = self._walk(self.soil_ph, 0.02, 4.2, 5.8)
        self.ec = self._walk(self.ec, 0.03, 0.05, 2.5)
        self.leaf_wetness = self._walk(
            self.leaf_wetness + (18.0 if raining else -3.0), 2.5, 0.0, 100.0)

        def r(metric: str, value: float, unit: str) -> dict:
            return {"metric": metric, "value": round(value, 2), "unit": unit}

        return [
            r("soil_moisture", self.soil_moisture, "%"),
            r("soil_temperature", self.soil_temperature, "C"),
            r("soil_ph", self.soil_ph, "pH"),
            r("ec", self.ec, "mS/cm"),
            r("air_temperature", self.air_temperature, "C"),
            r("humidity", self.humidity, "%"),
            r("rainfall", rainfall, "mm"),
            r("leaf_wetness", self.leaf_wetness, "%"),
        ]


def api(session: requests.Session, method: str, url: str, **kwargs) -> requests.Response:
    kwargs.setdefault("timeout", 15)
    return session.request(method, url, **kwargs)


def login(session: requests.Session, api_url: str, email: str, password: str) -> str:
    resp = api(session, "POST", f"{api_url}/api/v1/auth/login",
               json={"email": email, "password": password})
    if resp.status_code != 200:
        raise SystemExit(
            f"Login failed ({resp.status_code}) for {email}. "
            "Is the API running and the demo user seeded? "
            f"Response: {resp.text[:300]}")
    data = resp.json()
    token = data.get("access_token") or data.get("token")
    if not token:
        raise SystemExit(f"Login response had no access_token: {data}")
    return token


def first_plot_id(session: requests.Session, api_url: str, headers: dict) -> str:
    resp = api(session, "GET", f"{api_url}/api/v1/farms", headers=headers)
    if resp.status_code != 200:
        raise SystemExit(f"Could not list farms ({resp.status_code}): {resp.text[:300]}")
    farms = resp.json()
    if isinstance(farms, dict):
        farms = farms.get("items") or farms.get("farms") or []
    for farm in farms:
        resp = api(session, "GET",
                   f"{api_url}/api/v1/farms/{farm['id']}/plots", headers=headers)
        if resp.status_code != 200:
            continue
        plots = resp.json()
        if isinstance(plots, dict):
            plots = plots.get("items") or plots.get("plots") or []
        if plots:
            return plots[0]["id"]
    raise SystemExit(
        "No farm/plot found for this user. Create a farm and plot in the app "
        "first, or pass --plot-id.")


def register_simulated_device(session: requests.Session, api_url: str,
                              headers: dict, plot_id: str) -> tuple[str, str]:
    payload = {
        "plot_id": plot_id,
        "name": "SIMULATED sensor node (development)",
        "device_type": "simulator",
        "firmware_version": "simulator-1.0",
        "is_simulated": True,
    }
    for path in ("/api/v1/devices", "/api/v1/iot/devices"):
        resp = api(session, "POST", f"{api_url}{path}", headers=headers, json=payload)
        if resp.status_code in (200, 201):
            data = resp.json()
            device_id = data.get("id") or data.get("device_id")
            secret = data.get("device_secret") or data.get("secret")
            if device_id and secret:
                print(f"[simulator] registered SIMULATED device {device_id}")
                print("[simulator] device secret shown once — reuse it with "
                      "--device-id/--device-secret to avoid re-registering:")
                print(f"            {secret}")
                return device_id, secret
            raise SystemExit(f"Device registration response missing id/secret: {data}")
        if resp.status_code != 404:
            raise SystemExit(
                f"Device registration failed ({resp.status_code}): {resp.text[:300]}")
    raise SystemExit("No device registration endpoint found (/api/v1/devices).")


def send_telemetry(session: requests.Session, api_url: str, device_id: str,
                   device_secret: str, sequence: int, readings: list[dict]) -> bool:
    payload = {
        "sequence": sequence,
        "recorded_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "quality": "good",
        "is_simulated": True,
        "readings": readings,
    }
    resp = api(session, "POST", f"{api_url}/api/v1/iot/telemetry",
               headers={"X-Device-Id": device_id,
                        "X-Device-Secret": device_secret},
               json=payload)
    summary = ", ".join(f"{r['metric']}={r['value']}{r['unit']}" for r in readings)
    if resp.status_code in (200, 201):
        print(f"[SIMULATED] seq={sequence} accepted ({resp.status_code}): {summary}")
        return True
    print(f"[SIMULATED] seq={sequence} REJECTED ({resp.status_code}): "
          f"{resp.text[:300]} | {summary}", file=sys.stderr)
    return False


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Chiya Sathi SIMULATED sensor telemetry sender (local dev).")
    parser.add_argument("--api-url", default=os.getenv("CHIYA_API_URL", "http://localhost:8000"),
                        help="API base URL (default http://localhost:8000)")
    parser.add_argument("--device-id", default=os.getenv("CHIYA_DEVICE_ID"),
                        help="Existing simulated device UUID")
    parser.add_argument("--device-secret", default=os.getenv("CHIYA_DEVICE_SECRET"),
                        help="Device secret for --device-id")
    parser.add_argument("--email", default=os.getenv("CHIYA_EMAIL", "demo@chiyasathi.local"),
                        help="Demo user email (used to register a simulated device)")
    parser.add_argument("--password", default=os.getenv("CHIYA_PASSWORD", "Demo1234!"),
                        help="Demo user password (local development only)")
    parser.add_argument("--plot-id", default=os.getenv("CHIYA_PLOT_ID"),
                        help="Plot UUID to attach the simulated device to")
    parser.add_argument("--interval", type=float, default=10.0,
                        help="Seconds between readings (default 10)")
    parser.add_argument("--once", action="store_true",
                        help="Send a single telemetry payload and exit (for testing)")
    parser.add_argument("--count", type=int, default=0,
                        help="Send N payloads then exit (0 = until Ctrl-C)")
    parser.add_argument("--sequence-start", type=int, default=None,
                        help="First sequence number (default: current epoch seconds, "
                             "so restarts never collide with earlier dedup keys)")
    parser.add_argument("--seed", type=int, default=None,
                        help="Random seed for reproducible simulated values")
    args = parser.parse_args(argv)

    print(BANNER)
    api_url = args.api_url.rstrip("/")
    session = requests.Session()

    device_id, device_secret = args.device_id, args.device_secret
    if not (device_id and device_secret):
        print(f"[simulator] logging in as {args.email} to register a "
              "SIMULATED device (is_simulated=true)…")
        token = login(session, api_url, args.email, args.password)
        headers = {"Authorization": f"Bearer {token}"}
        plot_id = args.plot_id or first_plot_id(session, api_url, headers)
        device_id, device_secret = register_simulated_device(
            session, api_url, headers, plot_id)

    plot = SimulatedPlot(random.Random(args.seed))
    sequence = args.sequence_start if args.sequence_start is not None else int(time.time())
    sent = 0
    failures = 0
    try:
        while True:
            ok = send_telemetry(session, api_url, device_id, device_secret,
                                sequence, plot.next_readings())
            failures += 0 if ok else 1
            sent += 1
            sequence += 1
            if args.once or (args.count and sent >= args.count):
                break
            time.sleep(max(0.1, args.interval))
    except KeyboardInterrupt:
        print("\n[simulator] stopped by user")
    except requests.RequestException as exc:
        print(f"[simulator] cannot reach API at {api_url}: {exc}\n"
              "Start the backend first, e.g. uvicorn app.main:app --reload "
              "--port 8000 (from services/api).", file=sys.stderr)
        return 2
    print(f"[simulator] done: {sent} payload(s), {failures} failure(s). "
          "All data was SIMULATED.")
    return 1 if failures and sent == failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
