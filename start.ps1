
# Microsystems Field Companion - Local Startup

Write-Host "Starting Microsystems Smart Field Sales Platform..." -ForegroundColor Cyan

# Check whether backend is already running
$backendRunning = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue

if (-not $backendRunning) {
    Write-Host "Starting backend..." -ForegroundColor Yellow

    $backendCommand = "Set-Location '$PSScriptRoot\backend'; ..\.venv\Scripts\python.exe -m app.seed; ..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000"

    Start-Process powershell.exe -ArgumentList @("-NoExit", "-Command", $backendCommand)
}
else {
    Write-Host "Backend is already running on port 8000." -ForegroundColor Green
}

# Check whether frontend is already running
$frontendRunning = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue

if (-not $frontendRunning) {
    Write-Host "Starting frontend..." -ForegroundColor Yellow

    $frontendCommand = "Set-Location '$PSScriptRoot\frontend'; npm run dev -- --host 127.0.0.1 --port 5173 --strictPort"

    Start-Process powershell.exe -ArgumentList @("-NoExit", "-Command", $frontendCommand)
}
else {
    Write-Host "Frontend is already running on port 5173." -ForegroundColor Green
}

Write-Host "Backend API: http://127.0.0.1:8000/docs" -ForegroundColor Green
Write-Host "Frontend PWA: http://127.0.0.1:5173" -ForegroundColor Green
