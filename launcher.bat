@echo off
setlocal
cd /d "%~dp0"

title GitManager Local Server

echo ============================================
echo   GitManager - Local Git Project Explorer
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo Please install Node.js 18+ from https://nodejs.org/
    pause
    exit /b 1
)

where git >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Git is not installed or not in PATH.
    echo Please install Git from https://git-scm.com/
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [SETUP] Installing backend dependencies...
    call npm install
    if errorlevel 1 (
        echo [ERROR] Failed to install backend dependencies.
        pause
        exit /b 1
    )
)

if not exist "client\node_modules" (
    echo [SETUP] Installing frontend dependencies...
    call npm --prefix client install
    if errorlevel 1 (
        echo [ERROR] Failed to install frontend dependencies.
        pause
        exit /b 1
    )
)

set "NEED_BUILD=0"
if not exist "client\dist\index.html" set "NEED_BUILD=1"
if "%NEED_BUILD%"=="0" (
    powershell -NoProfile -Command "$dist = (Get-Item 'client\dist\index.html').LastWriteTimeUtc; $newer = Get-ChildItem -Path 'client\src' -Recurse -File | Where-Object { $_.LastWriteTimeUtc -gt $dist } | Select-Object -First 1; if ($newer) { exit 1 } else { exit 0 }"
    if errorlevel 1 set "NEED_BUILD=1"
)
if "%NEED_BUILD%"=="1" (
    echo [SETUP] Building frontend UI...
    call npm --prefix client run build
    if errorlevel 1 (
        echo [ERROR] Failed to build frontend UI.
        pause
        exit /b 1
    )
)

echo.
echo [START] Starting GitManager on http://127.0.0.1:3456
echo [INFO]  Press Ctrl+C to stop the server.
echo.

start "" /b cmd /c "timeout /t 2 /nobreak >nul && start http://127.0.0.1:3456"
node server/index.js

pause
