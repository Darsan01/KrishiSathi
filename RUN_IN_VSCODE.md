# Run Chiya Sathi locally in VS Code

Local-only setup: no App Store / Play Store, no cloud account, no physical
sensor needed. Sensor data comes from the built-in simulator and is labelled
**simulated** in the app.

After it starts, use [USER_MANUAL.md](USER_MANUAL.md) for every section and
role, [REVIEW_GUIDE.md](REVIEW_GUIDE.md) for the review checklist,
[docs/FINAL_ACCEPTANCE_CHECKLIST.md](docs/FINAL_ACCEPTANCE_CHECKLIST.md) for
acceptance evidence/external blockers, and
[docs/security/SECURITY_CHECKLIST.md](docs/security/SECURITY_CHECKLIST.md)
before any shared deployment.

## 1. Prerequisites

| Tool | Version | Check |
|---|---|---|
| Node.js | 20+ (LTS) | `node --version` |
| npm | comes with Node | `npm --version` |
| Python | 3.11+ | `python3 --version` (Windows: `python --version`) |
| VS Code | latest | — |
| Expo Go app | latest, on your phone | App Store / Play Store (installing Expo Go is the only store step; Chiya Sathi itself is not published) |

Optional: Docker Desktop — only if you want PostgreSQL/PostGIS + Redis +
Mosquitto instead of the default local SQLite database. Not required.

## 2. Unzip and open

1. Unzip `chiya-sathi.zip` somewhere without spaces in the path if possible.
2. VS Code → **File → Open Folder…** → select the unzipped `chiya-sathi` folder.
3. Open terminals with **Terminal → New Terminal**. You will use up to four
   terminals: backend, web, mobile, simulator. Rename them by right-clicking
   the terminal tab.

## One-click start (easiest of all)

- **Windows:** double-click `START_CHIYA.bat` in the project folder.
- **Mac/Linux:** run `./start-chiya.sh` in a terminal.
- **In VS Code:** Terminal → Run Task → `Chiya: 0 START EVERYTHING (one click)`.

It installs anything missing, seeds demo data (farm, soil sample, simulated
sensor readings), starts backend + web, and opens http://localhost:3000.
Login: `demo@chiyasathi.local` / `Demo1234!`

## Run buttons (step by step)

This project includes VS Code tasks. After opening the folder:
**Terminal → Run Task…** (or `Ctrl+Shift+P` → "Tasks: Run Task"), then run in order:

1. `Chiya: 1 Setup Backend (venv + install + seed)`
2. `Chiya: 2 Run Backend API (port 8000)` — leave this terminal running
3. `Chiya: 3 Setup Web + Mobile (npm install)`
4. `Chiya: 4 Run Web App (port 3000)` — then open http://localhost:3000
5. Optional: `Chiya: 5 Run Mobile (Expo Go QR)`, `Chiya: 6 Sensor Simulator (once)`, `Chiya: 8 Run All Tests`

VS Code will also offer to install the recommended extensions
(Python, ESLint, Prettier, Tailwind) from `.vscode/extensions.json`.

## 3. Backend API (Terminal 1) — http://localhost:8000

macOS / Linux:

```bash
cd services/api
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m app.seed
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Windows (PowerShell):

```powershell
cd services\api
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m app.seed
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Verify: open <http://localhost:8000/health> (should return OK) and
<http://localhost:8000/docs> (interactive API documentation).

Default database is a local SQLite file — zero setup. To use
PostgreSQL/PostGIS instead, start `docker compose -f infrastructure/docker/docker-compose.yml up -d db redis mqtt`
and set `DATABASE_URL` from `.env.example` before starting uvicorn.

## 4. Web app (Terminal 2) — http://localhost:3000

From the repository root:

```bash
npm install
npm run dev:web
```

Open <http://localhost:3000>. If the API runs somewhere other than
`http://localhost:8000`, copy `apps/web/.env.example` to `apps/web/.env.local`
and set `NEXT_PUBLIC_API_URL`, then restart the dev server.

## 5. Demo and admin logins

After running the seed step (section 3):

- Farmer demo — Email: `demo@chiyasathi.local`, Password: `Demo1234!`
- Admin (Phase 2 seed) — Email: `admin@chiyasathi.local`,
  Password: `Admin1234!`

The seed command prints the accounts it created/refreshed — if the printed
admin credentials differ from the above, trust the seed output. These are
local demonstration accounts only. Do not reuse these passwords anywhere
else, change the admin password before any non-local use, and do not expose
this local setup to the internet as-is. The admin account unlocks the admin
panel/stats; the farmer demo account must not see them.

### Optional: live weather key

Weather shows "not configured" until you add your own provider key — no
forecast is ever fabricated. To enable it:

1. Get a free key from OpenWeatherMap (openweathermap.org → API keys).
2. Copy `services/api/.env.example` to `services/api/.env` if needed and set
   `WEATHER_API_KEY=<your key>` and `WEATHER_PROVIDER=openweathermap`
   (or set the same variables in the backend terminal before starting).
3. Restart the backend, then open the Weather page. Never commit `.env`
   or share the key.

### Optional: two-factor authentication (2FA / TOTP)

Phase 2 adds TOTP two-factor authentication (authenticator-app codes):

1. Log in, open **Settings → Security**, and start 2FA enrolment.
2. Scan the QR code / enter the secret in an authenticator app
   (Google Authenticator, Microsoft Authenticator, Authy, etc.).
3. Enter the current 6-digit code to confirm enrolment, and save any
   recovery codes somewhere safe — losing both the phone and the recovery
   codes can lock the local account.
4. On later logins you will be asked for a fresh 6-digit code after the
   password. Codes are time-based, so keep your phone clock automatic.

2FA is test-verified (enrol → login challenge → disable). If enrolment
is not visible, your folder predates Phase 2 — overlay-copy the latest
ZIP and restart backend + web.

### Optional: AI leaf model (Scan Leaf predictions)

The trained model file ships in the ZIP
(`services/ml-service/models/tea_leaf_model.pt`, ~6 MB, held-out test
accuracy 0.958 with the caveats in STATUS.md). It needs PyTorch once:

1. In VS Code run task **Chiya: 9 Setup AI Model** (first time only,
   installs torch/torchvision CPU — a large download).
2. After that, `START_CHIYA.bat` / `start-chiya.sh` also starts the ML
   service on `http://127.0.0.1:8001`, and Scan Leaf uploads return a real
   predicted label + confidence. Without the ML service running, scans
   honestly stay `pending_model` — no prediction is invented.
3. Treat results as screening only: confirm serious or spreading cases
   with a qualified agricultural professional.

### Phase-3 mobile screens (learning progress + analytics)

In the Expo Go app: **Learning** (dashboard quick tools) shows completed
lessons and a Mark complete button per lesson; **Analytics** (dashboard
quick tools) shows your farm summary counts. Parent-verified 23 Dec 2026
(backend 23 tests, live progress 20%, analytics summary, PDF/CSV reports)
— see STATUS.md. If they show an error/empty state, the backend build
may predate the Phase-3 endpoints; overlay-copy the latest ZIP and
restart the backend. Note: after updating to Phase 3, log in once again
(old refresh tokens are rejected).

### Phase-4 mobile screens (disease library + seasonal calendar)

In the Expo Go app dashboard quick tools: **Diagnosis result** opens the
disease library (searchable list, tap an entry for description, severity
and sources — screening guidance only, confirm serious cases with an
expert); **Weather & risk** opens the seasonal calendar (month-by-month
activities, current month highlighted). Parent-verified 23 Dec 2026
(backend 27 tests, i18n 529, live disease library, manure calculator,
alerts check, December calendar, search filter, test notification) —
see STATUS.md. If they show an error/empty state, the backend build
may predate the Phase-4 endpoints (`GET /disease-library`,
`GET /calendar/seasonal`); overlay-copy the latest ZIP and restart the
backend.

### Phase-5 mobile screens (finance + harvest)

In the Expo Go app dashboard quick tools: **Farm summary** opens finance
records (income/expense summary, add a record with category, amount,
date and farm); **Crop** opens harvest records (add crop, quantity in
kg, date and farm; total shown at the top). Parent-verified 23 Dec 2026
(backend 33 tests, i18n 564, live finance/harvest/backup/headers) — if they show an
error/empty state, the backend build may predate the Phase-5 endpoints
(`GET/POST /finance`, `GET /finance/summary`, `GET/POST /harvest`);
overlay-copy the latest ZIP and restart the backend.

### Phase-6 mobile (avatar + weather forecast)

Your profile picture (when set) shows on the dashboard and in Settings;
otherwise your initials are shown. The dashboard weather card's
**Forecast** button opens current conditions plus the forecast list —
without a weather API key it honestly shows the not-configured message
instead of invented data. Parent-verified 23 Dec 2026 (backend 39 tests,
i18n 568, live avatar upload + forecast not-configured honesty).

### Phase-7 mobile (task repeat + expert queue)

On the Tasks tab, the **↻** button repeats a task one week later (the
original is untouched; offline repeats queue for sync). If you log in
with an expert or administrator account, Expert Support shows the full
request queue — open requests first — with a reply box and
in-progress/closed controls; farmers see the expert's reply on their
request. Parent-verified 23 Dec 2026 (backend 44 tests, i18n 591, live
task repeat/ICS/calibration/expert queue). If the queue shows only your
own requests, your account role is farmer or the backend build predates
the expert list behaviour.

## 6. Mobile app with Expo Go (Terminal 3)

Your phone cannot reach your laptop's `localhost` — it needs your laptop's
LAN IP address, and both devices must be on the same Wi-Fi network.

1. Find your laptop IP: macOS `ipconfig getifaddr en0`, Windows `ipconfig`
   (look for IPv4, e.g. `192.168.1.20`), Linux `hostname -I`.
2. Copy `apps/mobile/.env.example` to `apps/mobile/.env` and set:
   `EXPO_PUBLIC_API_URL=http://192.168.1.20:8000` (your IP).
3. Start Expo from the repository root:

```bash
npm install
cd apps/mobile
npx expo start
```

4. Scan the QR code with Expo Go (Android) or the Camera app (iOS).

The backend must be running with `--host 0.0.0.0` (section 3) so the phone
can reach it.

## 7. Sensor simulator (Terminal 4)

No physical ESP32 needed. The simulator sends clearly-labelled simulated
telemetry through the same ingestion path real hardware would use:

```bash
cd tools/sensor-simulator
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python simulator.py --once          # one simulated payload
python simulator.py --interval 10   # continuous, every 10 seconds
```

Windows: use `python` and `.venv\Scripts\activate`. The simulator logs in as
the demo user, registers a simulated device and posts telemetry to the API.
Watch readings appear on the web/mobile sensor dashboard, labelled
simulated. Full options: `tools/sensor-simulator/README.md`.

## 8. Run the tests

```bash
# Backend API tests
cd services/api && source .venv/bin/activate && python -m pytest -q

# Translation completeness (en / ne / hi must have identical keys)
npm run i18n:check

# Web typecheck + production build
npm run typecheck
npm run build:web
```

## 9. Troubleshooting

| Problem | Fix |
|---|---|
| `port 8000/3000 already in use` | Stop the other process, or change the port (`uvicorn ... --port 8001`, `npm run dev:web -- --port 3001`) and update the API URL env vars to match. |
| Web app loads but data fails / CORS error in browser console | Backend not running, or `NEXT_PUBLIC_API_URL` wrong. Check <http://localhost:8000/health> first; restart web after editing `.env.local`. |
| Phone shows network error | Phone and laptop on different Wi-Fi; API URL still says `localhost` (use LAN IP, section 6); backend started without `--host 0.0.0.0`; laptop firewall blocking Python/Node — allow them on private networks. |
| `python3` not found on Windows | Use `python`, and tick "Add Python to PATH" in the installer. |
| PowerShell refuses `Activate.ps1` | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or use `.venv\Scripts\activate.bat` in Command Prompt. |
| `npm install` errors | Delete `node_modules` and `package-lock.json` in the root, retry on Node 20+. Corporate/school networks may block the npm registry. |
| Expo QR code does not connect | Same Wi-Fi required; try `npx expo start --tunnel` (slower, needs internet). |
| Login fails with demo/admin account | Seed step not run, or database file deleted — rerun `python -m app.seed` with the venv active and use the credentials it prints. |
| Weather still says not configured | `WEATHER_API_KEY` not set in `services/api/.env` / backend terminal, or backend not restarted after setting it. |
| 2FA code rejected | Phone clock not automatic, or code expired — wait for a fresh 6-digit code and retry; use a recovery code if enrolment was interrupted. |
| Blank sensor dashboard | Simulator not running (section 7), or no device registered for the demo farm — check the simulator terminal for errors. |

## 10. Stop everything

`Ctrl+C` in each terminal. Your local database file and uploads stay in
`services/api/` for next time; delete them only if you want a clean start
(then rerun the seed).
