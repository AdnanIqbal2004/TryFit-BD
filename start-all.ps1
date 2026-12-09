#!/usr/bin/env pwsh
# Start-All.ps1 — One-command setup and runner for TryFit BD.
#
# First run:  Installs Python venv, PyTorch CUDA, backend deps,
#             downloads CatVTON source, installs frontend npm packages.
# Later runs: Just starts the backend + frontend servers.
#
# Usage:      pwsh start-all.ps1
# Then open:  http://localhost:5173/#try-on
# Stop:       Press CTRL+C (runs stop-all.ps1 logic automatically)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path "$PSScriptRoot"
$backendDir = Join-Path $repoRoot "backend"
$frontendDir = Join-Path $repoRoot "frontend"
$venvDir    = Join-Path $backendDir ".venv"
$pythonExe  = Join-Path $venvDir "Scripts\python.exe"
$pipExe     = Join-Path $venvDir "Scripts\pip.exe"
$uvicornExe = Join-Path $venvDir "Scripts\uvicorn.exe"

# ============================================================================
# Helper functions
# ============================================================================
function Write-Section([string]$title) {
    Write-Host ""
    Write-Host ("=" * 60) -ForegroundColor Cyan
    Write-Host $title -ForegroundColor Cyan
    Write-Host ("=" * 60) -ForegroundColor Cyan
}

function Write-Info([string]$msg) {
    Write-Host "[INFO] $msg" -ForegroundColor Gray
}

function Write-Success([string]$msg) {
    Write-Host "[OK]   $msg" -ForegroundColor Green
}

function Write-Warn([string]$msg) {
    Write-Host "[WARN] $msg" -ForegroundColor Yellow
}

function Write-Error([string]$msg) {
    Write-Host "[ERR]  $msg" -ForegroundColor Red
}

function Invoke-QuietNativeCommand([string]$filePath, [string[]]$arguments) {
    $previousErrorActionPreference = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & $filePath @arguments 2>&1 | Out-Null
        return $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previousErrorActionPreference
    }
}

# ============================================================================
# Cleanup on exit
# ============================================================================
$backendProcess = $null
$frontendProcess = $null

function Stop-AllServers {
    Write-Host ""
    Write-Host "CTRL+C detected — shutting down servers..." -ForegroundColor Yellow

    if ($null -ne $backendProcess -and -not $backendProcess.HasExited) {
        try { Stop-Process -Id $backendProcess.Id -Force -ErrorAction SilentlyContinue } catch {}
        Write-Host "Backend stopped." -ForegroundColor Gray
    }
    if ($null -ne $frontendProcess -and -not $frontendProcess.HasExited) {
        try { Stop-Process -Id $frontendProcess.Id -Force -ErrorAction SilentlyContinue } catch {}
        Write-Host "Frontend stopped." -ForegroundColor Gray
    }

    # Stop a remaining listener only when its command belongs to this checkout.
    foreach ($port in @(8000, 5173)) {
        $connections = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
        foreach ($connection in $connections) {
            $listener = Get-CimInstance Win32_Process -Filter "ProcessId = $($connection.OwningProcess)" -ErrorAction SilentlyContinue
            $commandLine = [string]$listener.CommandLine
            if ($commandLine -and $commandLine.Contains($repoRoot.Path)) {
                try { Stop-Process -Id $connection.OwningProcess -Force -ErrorAction SilentlyContinue } catch {}
            }
        }
    }

    Write-Host "All servers stopped." -ForegroundColor Green
    exit 0
}

# ============================================================================
# Step 0: Prerequisites
# ============================================================================
Write-Section "TRYFIT BD — SETUP & RUN"

Write-Info "Checking prerequisites..."

# Python
$pythonCmd = Get-Command "python" -ErrorAction SilentlyContinue
if (-not $pythonCmd) {
    $pythonCmd = Get-Command "py" -ErrorAction SilentlyContinue
}
if (-not $pythonCmd) {
    Write-Error "Python 3.11+ is required but not found on PATH."
    exit 1
}
$pythonVersion = $pythonCmd.Version
Write-Success "Python $($pythonVersion.Major).$($pythonVersion.Minor).$($pythonVersion.Build) found at $($pythonCmd.Source)"

if ($pythonVersion.Major -lt 3 -or ($pythonVersion.Major -eq 3 -and $pythonVersion.Minor -lt 11)) {
    Write-Warn "Python 3.11+ is recommended. Continuing anyway..."
}

# Node.js
$nodeCmd = Get-Command "node" -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    Write-Error "Node.js is required but not found on PATH."
    exit 1
}
Write-Success "Node.js $($nodeCmd.Version) found at $($nodeCmd.Source)"

# Git (for CatVTON clone fallback)
$gitCmd = Get-Command "git" -ErrorAction SilentlyContinue

# ============================================================================
# Step 1: Backend environment
# ============================================================================
Write-Section "STEP 1 — BACKEND ENVIRONMENT"

if (-not (Test-Path $pythonExe)) {
    Write-Info "Creating Python virtual environment at $venvDir ..."
    & $pythonCmd.Source -m venv $venvDir
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to create venv."
        exit 1
    }
    Write-Success "Venv created."
} else {
    Write-Success "Venv already exists."
}

# Upgrade pip
Write-Info "Upgrading pip..."
$pipUpgradeExitCode = Invoke-QuietNativeCommand -filePath $pipExe -arguments @("install", "--upgrade", "pip")
if ($pipUpgradeExitCode -ne 0) {
    Write-Warn "Could not upgrade pip; continuing with the installed version."
}

# Install PyTorch with CUDA support
Write-Info "Installing PyTorch (CUDA)..."
$torchInstallExitCode = Invoke-QuietNativeCommand -filePath $pipExe -arguments @("install", "torch", "torchvision", "torchaudio", "--index-url", "https://download.pytorch.org/whl/cu128")
if ($torchInstallExitCode -ne 0) {
    Write-Warn "PyTorch CUDA install failed, trying CPU-only..."
    $torchInstallExitCode = Invoke-QuietNativeCommand -filePath $pipExe -arguments @("install", "torch", "torchvision", "torchaudio")
}
if ($torchInstallExitCode -ne 0) {
    Write-Error "PyTorch could not be installed. Check the Python version and network connection, then retry."
    exit 1
}
Write-Success "PyTorch installed."

# Install backend package dependencies
Write-Info "Installing backend dependencies..."
$backendInstallExitCode = Invoke-QuietNativeCommand -filePath $pipExe -arguments @("install", "-e", "backend")
if ($backendInstallExitCode -ne 0) {
    # Try from backend dir
    Push-Location $backendDir
    try {
        $backendInstallExitCode = Invoke-QuietNativeCommand -filePath $pipExe -arguments @("install", "-e", ".")
    } finally {
        Pop-Location
    }
}
if ($backendInstallExitCode -ne 0) {
    Write-Error "Backend dependencies could not be installed."
    exit 1
}
Write-Success "Backend dependencies installed."

# Install additional AI dependencies for CatVTON
Write-Info "Installing CatVTON AI dependencies..."
$aiDeps = @(
    "opencv-python", "Pillow", "PyYAML", "scipy", "scikit-image",
    "tqdm", "transformers", "accelerate", "fvcore", "cloudpickle",
    "omegaconf", "pycocotools", "av", "peft", "sentencepiece", "protobuf",
    "diffusers", "matplotlib", "setuptools", "huggingface_hub"
)
foreach ($dep in $aiDeps) {
    $dependencyExitCode = Invoke-QuietNativeCommand -filePath $pipExe -arguments @("install", $dep)
    if ($dependencyExitCode -ne 0) {
        Write-Warn "Could not install optional CatVTON dependency: $dep"
    }
}
Write-Success "AI dependencies installed."

# Try to install detectron2 (needed for DensePose automatic masking)
Write-Info "Attempting detectron2 install (for DensePose masking)..."
try {
    $detectronInstallExitCode = Invoke-QuietNativeCommand -filePath $pipExe -arguments @("install", "detectron2")
    if ($detectronInstallExitCode -eq 0) {
        Write-Success "detectron2 installed."
    } else {
        Write-Warn "detectron2 not installed (DensePose masking will use stub fallback)."
    }
} catch {
    Write-Warn "detectron2 install skipped (DensePose masking will use stub fallback)."
}

# Verify torch + CUDA
Write-Info "Verifying CUDA..."
$cudaCheck = & $pythonExe -c 'import torch; print("cuda=" + str(torch.cuda.is_available()))' 2>$null
if ($cudaCheck -match "cuda=True") {
    Write-Success "CUDA is available."
} else {
    Write-Warn "CUDA not available (CPU-only mode)."
}

# ============================================================================
# Step 2: CatVTON source
# ============================================================================
Write-Section "STEP 2 — CATVTON SOURCE"
$catvtonDir = Join-Path $repoRoot "third_party\CatVTON"
$pipelinePy = Join-Path $catvtonDir "model\pipeline.py"

if (-not (Test-Path $pipelinePy)) {
    Write-Info "CatVTON source not found. Downloading from HuggingFace Spaces..."
    $downloadScript = @"
from huggingface_hub import snapshot_download
import os
path = snapshot_download(
    repo_id='zhengchong/CatVTON',
    revision='24a6952918a8c6168b89ae32ad61e7e447e3987b',
    repo_type='space',
    local_dir='$catvtonDir',
    ignore_patterns=['*.bin','*.safetensors','*.pth','*.pt','*.ckpt','*.onnx','.git/*'],
)
print('Downloaded to:', path)
"@
    $downloadOutput = & $pythonExe -c $downloadScript 2>&1
    $downloadExitCode = $LASTEXITCODE
    $downloadOutput | ForEach-Object { Write-Host $_ }
    if ($downloadExitCode -eq 0 -and (Test-Path $pipelinePy)) {
        Write-Success "CatVTON source downloaded."
    } else {
        Write-Warn "Could not download CatVTON source (live try-on will be unavailable)."
    }
} else {
    Write-Success "CatVTON source already present."
}

# ============================================================================
# Step 3: Frontend environment
# ============================================================================
Write-Section "STEP 3 — FRONTEND ENVIRONMENT"
$nodeModules = Join-Path $frontendDir "node_modules"

if (-not (Test-Path $nodeModules)) {
    Write-Info "Installing frontend npm packages..."
    $npmInstallExitCode = Invoke-QuietNativeCommand -filePath "npm" -arguments @("ci", "--prefix", $frontendDir)
    if ($npmInstallExitCode -ne 0) {
        Write-Warn "npm ci failed, trying npm install..."
        $npmInstallExitCode = Invoke-QuietNativeCommand -filePath "npm" -arguments @("install", "--prefix", $frontendDir)
    }
    if ($npmInstallExitCode -ne 0) {
        Write-Error "Frontend dependencies could not be installed."
        exit 1
    }
    Write-Success "Frontend dependencies installed."
} else {
    Write-Success "Frontend dependencies already installed."
}

# ============================================================================
# Step 4: Start servers
# ============================================================================
Write-Section "STEP 4 — STARTING SERVERS"

# Environment variables for the backend
$env:OPENBLAS_NUM_THREADS = "1"
$env:PYTHONPATH = "$repoRoot\third_party\CatVTON"
$env:HF_HOME = "$repoRoot\backend\data\hf_cache"

# Start Backend
Write-Info "Starting backend on http://127.0.0.1:8000 ..."
$backendProcess = Start-Process -FilePath $uvicornExe `
    -ArgumentList "app.main:app", "--host", "127.0.0.1", "--port", "8000" `
    -WorkingDirectory $backendDir `
    -PassThru `
    -WindowStyle Hidden
Write-Success "Backend started (PID $($backendProcess.Id))."

# Wait for backend to be ready
Write-Info "Waiting for backend to be ready..."
$backendReady = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 2
    try {
        $response = Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/health" -TimeoutSec 5 -ErrorAction SilentlyContinue
        if ($response -and $response.status -eq "ok") {
            $backendReady = $true
            break
        }
    } catch {}
    Write-Host "  waiting... ($i)" -ForegroundColor DarkGray
}

if ($backendReady) {
    Write-Success "Backend is ready."
} else {
    Write-Warn "Backend did not respond to health check (may still be starting)."
}

# Start Frontend
Write-Info "Starting frontend on http://localhost:5173 ..."
$frontendProcess = Start-Process -FilePath "npm" `
    -ArgumentList "run", "dev" `
    -WorkingDirectory $frontendDir `
    -PassThru `
    -WindowStyle Hidden
Write-Success "Frontend started (PID $($frontendProcess.Id))."

Write-Host ""
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "  TRYFIT BD IS RUNNING" -ForegroundColor Green
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "  Frontend: http://localhost:5173/#try-on" -ForegroundColor Gray
Write-Host "  Backend:  http://127.0.0.1:8000" -ForegroundColor Gray
Write-Host "  API docs: http://127.0.0.1:8000/docs" -ForegroundColor Gray
Write-Host ""
Write-Host "Press CTRL+C to stop both servers." -ForegroundColor Yellow
Write-Host ""

# Wait for user to stop
try {
    while ($true) {
        Start-Sleep -Seconds 5
        if ($backendProcess.HasExited) {
            Write-Warn "Backend process exited unexpectedly."
            break
        }
        if ($frontendProcess.HasExited) {
            Write-Warn "Frontend process exited unexpectedly."
            break
        }
    }
} catch {
    # Ctrl+C
} finally {
    Stop-AllServers
}
