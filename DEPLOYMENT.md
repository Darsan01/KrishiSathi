# KrishiSathi — Production Deployment Guide

Single-VPS deployment with Docker Compose: PostgreSQL/PostGIS, Redis,
Mosquitto MQTT, FastAPI api, ML service (trained model included), Next.js
web, and Caddy for automatic HTTPS. Only ports 80/443 face the internet;
database, Redis and ML are internal-only, app ports bind to localhost.

> **Honesty note:** this stack was authored and syntax-validated in the build
> environment, where Docker was unavailable — it has **not** been executed
> end-to-end there. Treat the first `up` on your server as a test and run the
> smoke checks in §6 before inviting users.

## 1. Server + domain
- VPS: Ubuntu 22.04/24.04, ≥2 vCPU, ≥4 GB RAM (ML inference is CPU-only),
  ≥40 GB disk.
- Install Docker Engine + Compose plugin (docs.docker.com), create a
  non-root sudo user, enable the firewall:
  `sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable`
- DNS: `A` record for your domain (e.g. `chiya.example.com`) → server IP.
  Wait for it to resolve before starting Caddy (Let's Encrypt HTTP challenge).

## 2. Get the code
```bash
git clone <your-repo-url> chiya-sathi   # or unzip the project ZIP
cd chiya-sathi
```
Build context note: never build from a folder containing `node_modules/` or
Python `.venv/` directories (huge/slow context) — use a fresh clone or the
clean ZIP.

## 3. Configure secrets
```bash
cp .env.production.example .env.production
chmod 600 .env.production
openssl rand -hex 32        # run twice: POSTGRES_PASSWORD and JWT_SECRET
```
Edit `.env.production`: set `DOMAIN`, `NEXT_PUBLIC_API_URL=https://<domain>`,
`CORS_ORIGINS=https://<domain>`, `TRUSTED_HOSTS=<domain>`, the two generated
secrets, and optionally `OPENWEATHER_API_KEY` (free key from
openweathermap.org; without it weather honestly returns `not_configured`).
Never commit `.env.production`.

## 4. Start
```bash
docker compose --env-file .env.production \
  -f infrastructure/docker/docker-compose.prod.yml --profile proxy \
  up -d --build
docker compose --env-file .env.production \
  -f infrastructure/docker/docker-compose.prod.yml ps
```
First build takes a while (CPU PyTorch for the ML service).

## 5. First-run account safety (important)
The seed creates local demo accounts (`demo@chiyasathi.local`,
`admin@chiyasathi.local`) with well-known passwords. On a public server:
1. Log in as admin, **change the admin password immediately**
   (Settings → Change password), enable 2FA.
2. Delete or disable the demo farmer account, or change its password too.
3. Confirm `ALLOW_PRIVILEGED_REGISTRATION=false` (already forced in compose).

## 6. Smoke checks
```bash
curl -fsS https://<domain>/health          # {"status":"ok",...}
curl -fsS https://<domain>/api/v1/weather/forecast?lat=26.9\&lon=87.9
# open https://<domain> in a browser, log in, upload a leaf photo (Scan Leaf)
docker compose --env-file .env.production \
  -f infrastructure/docker/docker-compose.prod.yml logs -f api ml-service
```

## 7. Reverse proxy alternatives
Caddy (profile `proxy`, `infrastructure/caddy/Caddyfile`) is the default:
automatic HTTPS, `/api/*` → api:8000, rest → web:3000. Without the profile,
app ports are on `127.0.0.1:3000/8000` for your own nginx, e.g.:
```nginx
server {
    listen 443 ssl;
    server_name chiya.example.com;
    # ssl_certificate ...; (certbot)
    location /api/ { proxy_pass http://127.0.0.1:8000; proxy_set_header Host $host; }
    location /     { proxy_pass http://127.0.0.1:3000; proxy_set_header Host $host; }
}
```

## 8. MQTT / real sensors
Default compose binds MQTT to localhost only with the dev config
(anonymous, plaintext) — safe because it is not internet-facing. Before
connecting real ESP32 devices over the internet: enable the TLS listener
(8883), per-device password/ACL files in
`infrastructure/mqtt/mosquitto.conf`, publish `8883:8883`, and remove the
plaintext listener. Never expose anonymous plaintext MQTT.

## 9. Backups
```bash
./scripts/backup.sh                 # db dump + uploads tarball into ./backups
# cron example (daily 02:30), then sync ./backups off-server:
# 30 2 * * * cd /home/<user>/chiya-sathi && ./scripts/backup.sh >> backups/cron.log 2>&1
./scripts/restore.sh backups/db-<stamp>.sql.gz backups/uploads-<stamp>.tar.gz
```
Back up `.env.production` separately in a password manager — a DB dump
without the JWT/DB secrets still restores, but sessions/secrets rotate.

## 10. Updates + rollback
```bash
./scripts/backup.sh                                  # always first
git pull                                             # or unzip new release over
docker compose --env-file .env.production \
  -f infrastructure/docker/docker-compose.prod.yml --profile proxy up -d --build
```
Rollback: check out the previous release (`git checkout <tag>`) and re-run
the same `up -d --build`; restore the pre-update backup only if the new
version migrated data incompatibly. Tag known-good releases (`git tag v1.0`).

## 11. Operations
- Logs rotate automatically (10 MB × 3 per service). `docker compose ... logs -f`
- Disk: watch `docker system df`; prune old images after updates
  (`docker image prune -f`).
- Uptime: point an external monitor at `https://<domain>/health`.
- Mobile app: build with Expo/EAS pointing `EXPO_PUBLIC_API_URL` at
  `https://<domain>` (store publishing is a separate, manual process).
