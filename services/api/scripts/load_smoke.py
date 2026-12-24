#!/usr/bin/env python3
"""Small concurrent load smoke test for a locally running Chiya Sathi API.

Examples:
  python scripts/load_smoke.py --requests 20
  python scripts/load_smoke.py --base-url http://127.0.0.1:8000 \
      --email demo@chiyasathi.local --password 'Demo1234!' --requests 20

Sends concurrent GET /health and POST /api/v1/auth/login requests, then
prints a JSON summary (counts, status codes, latency ms). Exits non-zero
if any request fails. This is a smoke check, not a capacity benchmark.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import statistics
import time
from collections import Counter

import httpx


async def _one(client: httpx.AsyncClient, kind: str, args) -> dict:
    start = time.perf_counter()
    try:
        if kind == "health":
            resp = await client.get("/health")
        else:
            resp = await client.post("/api/v1/auth/login", json={
                "email": args.email, "password": args.password})
        return {"kind": kind, "status": resp.status_code,
                "ms": (time.perf_counter() - start) * 1000}
    except httpx.HTTPError as exc:
        return {"kind": kind, "status": 0, "error": str(exc),
                "ms": (time.perf_counter() - start) * 1000}


async def run(args) -> int:
    kinds = ["health" if i % 2 == 0 else "login" for i in range(args.requests)]
    semaphore = asyncio.Semaphore(args.concurrency)
    async with httpx.AsyncClient(base_url=args.base_url, timeout=args.timeout,
                                 trust_env=False) as client:
        async def guarded(kind):
            async with semaphore:
                return await _one(client, kind, args)
        started = time.perf_counter()
        results = await asyncio.gather(*(guarded(k) for k in kinds))
        elapsed = time.perf_counter() - started
    latencies = sorted(r["ms"] for r in results)
    failures = [r for r in results if r["status"] != 200]
    summary = {
        "base_url": args.base_url,
        "requests": len(results),
        "concurrency": args.concurrency,
        "elapsed_s": round(elapsed, 3),
        "requests_per_s": round(len(results) / elapsed, 1) if elapsed else None,
        "status_counts": dict(Counter(str(r["status"]) for r in results)),
        "by_kind": dict(Counter(r["kind"] for r in results)),
        "latency_ms": {
            "min": round(latencies[0], 1),
            "median": round(statistics.median(latencies), 1),
            "p95": round(latencies[min(len(latencies) - 1,
                                        int(len(latencies) * 0.95))], 1),
            "max": round(latencies[-1], 1),
        },
        "failures": failures[:5],
    }
    print(json.dumps(summary, indent=2))
    return 1 if failures else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--email", default="demo@chiyasathi.local")
    parser.add_argument("--password", default="Demo1234!")
    parser.add_argument("--requests", type=int, default=20)
    parser.add_argument("--concurrency", type=int, default=5)
    parser.add_argument("--timeout", type=float, default=10.0)
    args = parser.parse_args()
    return asyncio.run(run(args))


if __name__ == "__main__":
    raise SystemExit(main())
