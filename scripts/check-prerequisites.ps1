[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
foreach ($Tool in @('git.exe', 'gh.exe', 'python.exe', 'node.exe', 'npm.cmd')) {
    if (-not (Get-Command $Tool -ErrorAction SilentlyContinue)) { throw "Missing $Tool. Install Git for Windows, GitHub CLI, Python 3.11+ and Node.js 22.14.0. Visual Studio is not required locally." }
}
& git.exe --version
if ($LASTEXITCODE -ne 0) { throw 'Git could not run.' }
& python.exe -c 'import sys; assert sys.version_info >= (3, 11), "Python 3.11+ required"'
if ($LASTEXITCODE -ne 0) { throw 'Python 3.11+ is required.' }
$Node = & node.exe -p 'process.versions.node'
if ($LASTEXITCODE -ne 0 -or [version]$Node -lt [version]'22.14.0') { throw 'Node.js 22.14.0+ is required; CI pins 22.14.0.' }
Write-Host 'Setup prerequisites found. No native build tools are needed locally.'
