# Complete codebase audit (24 Dec 2026)
Baseline commits: ac23ce5 (final sync), 26cd3c1 (advanced enhancements). Baseline evidence: backend 59 tests, ML 4 tests, i18n 649 keys en/ne/hi, web+mobile typecheck, web build.
## Actual findings
- Monorepo working: Next.js web, Expo mobile, FastAPI (single large main.py, ~340 defs/routes), ML service with trained MobileNetV3 artifact, ESP32 firmware (not compiled/flashed here), simulator, shared packages, legacy prototype preserved.
- Mobile auth root cause: `apps/mobile/src/context.tsx:32` defaults API to http://localhost:8000 — on a physical phone localhost is the phone, so registration/login fail unless EXPO_PUBLIC_API_URL is set to the laptop LAN IP. No connection diagnostics existed.
- Web has ROLE_SECTIONS role-filtered nav (page.tsx:98); mobile tabs/quick tools were largely shared across roles.
- No `super_admin` role existed before this repair (grep: zero hits); platform_administrator was highest.
- ML: one trained tea-leaf model (CC BY-NC data, experimental), training scripts exist, but no dataset registry, training-job queue, model registry, approval/deployment workflow.
- Satellite/relay/weather are honest not-configured interfaces; no fake data.
- CI workflow file cannot be pushed by the GitHub App (workflows permission); existing CI remains.
## Preservation
No working feature deleted; changes additive; existing model artifact untouched.
