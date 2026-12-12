@echo off
rem Starts the editor from its source folder. With Node.js on the PC it fetches the editor's
rem parts the first time, builds the editor and starts it. It says in words what is missing
rem instead of going on to start a program that is not there.
cd /d "%~dp0"
where npm >nul 2>nul
if errorlevel 1 goto nonode

if exist node_modules\electron\dist\electron.exe goto build
echo First run: installing the editor's parts. This takes a few minutes...
call npm install
if exist node_modules\electron\dist\electron.exe goto build

rem The install can end without the program the editor runs in (Electron fetches it in a
rem step of its own, and that download sometimes fails or is not allowed to run). Ask for it once more.
if not exist node_modules\electron\install.js goto noparts
echo.
echo The program the editor runs in did not arrive. Fetching it once more...
call node node_modules\electron\install.js
if exist node_modules\electron\dist\electron.exe goto build
goto noelectron

:build
call npm run build >nul
if not exist out\main\index.js goto nobuild
start "" "node_modules\electron\dist\electron.exe" .
exit /b 0

:nonode
if exist out\main\index.js if exist node_modules\electron\dist\electron.exe (
  start "" "node_modules\electron\dist\electron.exe" .
  exit /b 0
)
echo Node.js is not installed, and the editor's parts are not here yet.
echo.
echo If you only want to USE the editor, you have the wrong download: this is its source
echo code. Take "Download for Windows" on the editor's page instead.
echo.
echo To build it yourself: install Node.js LTS from nodejs.org, then run this again.
pause
exit /b 1

:noparts
echo.
echo "npm install" did not finish: the editor's parts are not here.
echo Look at what it printed above, check the internet connection, and run this again.
pause
exit /b 1

:noelectron
echo.
echo The program the editor runs in (node_modules\electron\dist\electron.exe) could not be
echo fetched. It is one download of over 100 MB from github.com.
echo  - Check the internet connection and run this again.
echo  - On a network that inspects traffic (many offices), run this in a terminal first:
echo        set NODE_OPTIONS=--use-system-ca
echo    and then start this file from that same terminal.
echo.
echo If you only want to USE the editor, take "Download for Windows" on the editor's page:
echo that copy needs none of this.
pause
exit /b 1

:nobuild
echo.
echo The editor could not be built. To see why, run in this folder:  npm run build
pause
exit /b 1
