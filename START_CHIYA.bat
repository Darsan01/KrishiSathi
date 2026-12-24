@echo off
title Chiya Sathi - one-click start
cd /d "%~dp0"
echo ============================================
echo   Chiya Sathi - starting everything for you
echo ============================================
where python >nul 2>nul || (echo Python not found. Install Python 3.11+ from python.org, tick "Add Python to PATH". & pause & exit /b 1)
where node >nul 2>nul || (echo Node.js not found. Install Node 20 LTS from nodejs.org. & pause & exit /b 1)
if not exist services\api\.venv\Scripts\python.exe (
  echo [1/5] Creating backend environment...
  cd services\api && python -m venv .venv && cd ..\..
)
echo [2/5] Installing backend packages + demo data...
services\api\.venv\Scripts\pip install -q -r services\api\requirements.txt
cd services\api && .venv\Scripts\python -m app.seed && cd ..\..
if not exist node_modules (
  echo [3/5] Installing web packages - first time only, please wait...
  call npm install
) else (
  echo [3/5] Web packages already installed.
)
echo [4/5] Starting backend on http://localhost:8000 ...
start "Chiya Backend" cmd /k "cd /d %~dp0services\api && .venv\Scripts\uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
timeout /t 4 /nobreak >nul
if exist services\ml-service\.venv\Scripts\python.exe (
  echo Starting AI model service on http://localhost:8001 ...
  start "Chiya AI Model" cmd /k "cd /d %~dp0services\ml-service && .venv\Scripts\python -m uvicorn main:app --host 127.0.0.1 --port 8001"
)
echo [5/5] Starting web app on http://localhost:3000 ...
start "Chiya Web" cmd /k "cd /d %~dp0 && npm run dev:web"
timeout /t 6 /nobreak >nul
start http://localhost:3000
echo.
echo Done! Login: demo@chiyasathi.local / Demo1234!
echo Keep the two black windows open while using the app. Close them to stop.
pause
