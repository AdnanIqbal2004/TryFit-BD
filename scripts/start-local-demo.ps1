param(
    [ValidateRange(1, 65535)]
    [int] $Port = 8014,
    [string] $Python
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $project 'backend'
if (-not $Python) {
    $Python = Join-Path $backend '.venv/Scripts/python.exe'
}
if (-not (Test-Path -LiteralPath $Python -PathType Leaf)) {
    throw 'Set up backend/.venv first or pass the path to your Python executable with -Python.'
}
$Python = (Resolve-Path -LiteralPath $Python).Path

if (-not (Test-Path -LiteralPath (Join-Path $project 'frontend/dist/index.html'))) {
    throw 'Build the frontend first with npm --prefix frontend run build.'
}

$address = "http://127.0.0.1:$Port"
$previousBaseUrl = [Environment]::GetEnvironmentVariable('TRYFIT_APP_BASE_URL', 'Process')
Push-Location -LiteralPath $backend
try {
    $env:TRYFIT_APP_BASE_URL = $address
    Write-Host "TryFit BD at $address"
    & $Python -m uvicorn app.main:app --host 127.0.0.1 --port $Port
    if ($LASTEXITCODE -ne 0) {
        throw "Uvicorn exited with code $LASTEXITCODE."
    }
} finally {
    [Environment]::SetEnvironmentVariable('TRYFIT_APP_BASE_URL', $previousBaseUrl, 'Process')
    Pop-Location
}
