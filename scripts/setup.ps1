[CmdletBinding()]
param([ValidateSet('Check', 'Lockfile')][string]$Stage = 'Check')
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'check-prerequisites.ps1')
if ($Stage -eq 'Lockfile') {
    $Desktop = Join-Path (Split-Path -Parent $PSScriptRoot) 'desktop'
    Push-Location $Desktop
    try {
        # Metadata resolution only: no dependency scripts, compilation or tests.
        & npm.cmd install --package-lock-only --ignore-scripts --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'Lockfile preparation failed. No build was attempted.' }
    } finally { Pop-Location }
    Write-Host 'Review and commit desktop/package-lock.json. CI uses npm ci.'
}
