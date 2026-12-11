@echo off
cd /d "%~dp0"
where npm >nul 2>nul
if %errorlevel%==0 (
  if not exist node_modules\electron\dist\electron.exe (
    echo First run: installing the editor's parts. This takes a few minutes...
    call npm install
  )
  call npm run build >nul
) else (
  if not exist out\main\index.js (
    echo Node.js is not installed and the editor has not been built yet.
    echo Install Node.js LTS from nodejs.org, then run this again.
    pause
    exit /b 1
  )
)
start "" "node_modules\electron\dist\electron.exe" .
