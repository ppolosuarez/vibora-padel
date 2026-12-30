@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta Node.js. Instalalo desde https://nodejs.org y vuelve a abrir este archivo.
  pause
  exit /b
)
if not exist node_modules call npm install --omit=dev
echo.
echo Abriendo http://localhost:3000 ... No cierres esta ventana mientras juegas.
start "" /min cmd /c "ping -n 4 127.0.0.1 >nul & start http://localhost:3000"
node --env-file=dev.env server/index.js
pause
