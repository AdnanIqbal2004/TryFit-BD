#!/usr/bin/env pwsh
# Stop-All.ps1 — Stops both TryFit BD backend and frontend servers.
#
# Usage:
#   pwsh stop-all.ps1

$ErrorActionPreference = "SilentlyContinue"

Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "  TryFit BD — Stopping Backend + Frontend" -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan

$stopped = 0

# --- Fallback: stop listeners only when their command belongs to this checkout ---
$repoRoot = (Resolve-Path $PSScriptRoot).Path
$ports = @(8000, 5173)
foreach ($port in $ports) {
    $connections = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    foreach ($connection in $connections) {
        $listener = Get-CimInstance Win32_Process -Filter "ProcessId = $($connection.OwningProcess)" -ErrorAction SilentlyContinue
        $commandLine = [string]$listener.CommandLine
        if ($commandLine -and $commandLine.Contains($repoRoot)) {
            try {
                Write-Host "Stopping TryFit BD listener on port $port (PID $($connection.OwningProcess))..." -ForegroundColor Yellow
                Stop-Process -Id $connection.OwningProcess -Force -ErrorAction Stop
                $stopped++
            } catch {
                Write-Host "  Could not stop PID $($connection.OwningProcess) on port $port" -ForegroundColor Red
            }
        }
    }
}

if ($stopped -eq 0) {
    Write-Host "No TryFit BD servers were running." -ForegroundColor Gray
} else {
    Write-Host "`nStopped $stopped process(es)." -ForegroundColor Green
}

Write-Host "Done." -ForegroundColor Cyan
