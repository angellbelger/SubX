@echo off
title Prisma Quantum - first-time setup
rem Called by "Start Prisma Quantum.exe" when the Electron runtime is not installed yet.
cd /d "%~dp0.."

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install the LTS version from https://nodejs.org and open Prisma Quantum again.
  start "" https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules\electron\package.json" (
  echo Installing Prisma Quantum. This takes a minute or two...
  call npm install
  if errorlevel 1 goto :fail
)

rem Newer npm versions skip install scripts, so Electron's runtime may not be downloaded yet.
if not exist "node_modules\electron\dist\electron.exe" (
  echo Downloading the Electron runtime...
  node "node_modules\electron\install.js"
  if errorlevel 1 goto :fail
)

if not exist "node_modules\electron\dist\electron.exe" goto :fail
exit /b 0

:fail
echo.
echo Installation failed. Check your internet connection and try again.
echo If it keeps failing, delete the node_modules folder and open Prisma Quantum again.
pause
exit /b 1
