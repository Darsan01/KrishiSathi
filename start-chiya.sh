#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
echo "Chiya Sathi - starting everything for you"
command -v python3 >/dev/null || { echo "Install Python 3.11+ first."; exit 1; }
command -v node >/dev/null || { echo "Install Node 20 LTS first."; exit 1; }
[ -x services/api/.venv/bin/python ] || python3 -m venv services/api/.venv
services/api/.venv/bin/pip install -q -r services/api/requirements.txt
(cd services/api && .venv/bin/python -m app.seed)
[ -d node_modules ] || npm install
(cd services/api && .venv/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port 8000) &
sleep 4
[ -x services/ml-service/.venv/bin/python ] && (cd services/ml-service && .venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8001) &
echo "Web: http://localhost:3000  Login: demo@chiyasathi.local / Demo1234!"
command -v open >/dev/null && open http://localhost:3000 || true
command -v xdg-open >/dev/null && xdg-open http://localhost:3000 || true
npm run dev:web
