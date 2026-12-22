[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][ValidateSet('Prepare', 'Compile', 'Package')][string]$Stage,
    [ValidateSet('Debug', 'Release')][string]$Configuration = 'Debug',
    [switch]$Unsigned
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'This script may run only in GitHub Actions. Local builds and packaging are prohibited.' }
$Root = Split-Path -Parent $PSScriptRoot
$Desktop = Join-Path $Root 'desktop'
$Artifacts = Join-Path $Root 'artifacts'
$Config = Get-Content -LiteralPath (Join-Path $Desktop 'config.json') -Raw | ConvertFrom-Json
$Version = (Get-Content -LiteralPath (Join-Path $Desktop 'version.json') -Raw | ConvertFrom-Json).version
$Parts = $env:GITHUB_REPOSITORY.Split('/')
$FontAssets = @('Vazirmatn-Regular.ttf', 'Vazirmatn-Medium.ttf', 'Vazirmatn-SemiBold.ttf', 'Vazirmatn-Bold.ttf', 'OFL.txt')
$FontSource = Join-Path $Desktop 'assets\fonts'

function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE." }
}
function Get-MSBuild {
    $VsWhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
    $Install = & $VsWhere -latest -products '*' -version '[17.0,18.0)' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if (-not $Install) { throw 'VS2022 x64 C++ tools were not found on the runner.' }
    return (Join-Path $Install 'MSBuild\Current\Bin\MSBuild.exe')
}

Push-Location $Desktop
try {
    switch ($Stage) {
        'Prepare' {
            if (-not (Test-Path -LiteralPath 'package-lock.json')) { throw 'A reviewed desktop/package-lock.json must be committed. Run setup.ps1 -Stage Lockfile (metadata only).' }
            Invoke-Checked 'python.exe' @((Join-Path $Root 'release.py'), '--check-version')
            Invoke-Checked 'npm.cmd' @('ci', '--no-audit', '--no-fund')
            if ($Config.githubOwner -and $Config.githubOwner -cne $Parts[0]) { throw 'Configured distribution owner differs from this repository. Separate distribution requires a dedicated publication adapter.' }
            if ($Config.githubRepository -and $Config.githubRepository -cne $Parts[1]) { throw 'Configured distribution repository differs from this repository.' }
            $Config.githubOwner = $Parts[0]; $Config.githubRepository = $Parts[1]
            $Config | ConvertTo-Json | Set-Content -LiteralPath 'config.json' -Encoding UTF8
            $Scaffold = Join-Path $Desktop '.native-scaffold'
            if (Test-Path -LiteralPath 'windows') { throw 'Native projects are CI-generated. Remove tracked native output through a reviewed source change, not this script.' }
            New-Item -ItemType Directory -Path $Scaffold | Out-Null
            foreach ($File in @('package.json', 'app.json', 'index.js', 'react-native.config.js')) {
                Copy-Item -LiteralPath (Join-Path $Desktop $File) -Destination (Join-Path $Scaffold $File)
            }
            Push-Location $Scaffold
            try {
                # Use the CLI shipped with the pinned RNW dependency, never an unpinned initializer.
                Invoke-Checked (Join-Path $Desktop 'node_modules\.bin\react-native.cmd') @('init-windows', '--overwrite', '--template', 'old/uwp-cpp-app')
            } finally { Pop-Location }
            if (-not (Test-Path -LiteralPath (Join-Path $Scaffold 'windows\SmartDNS.sln'))) { throw 'Pinned RNW CLI did not generate the expected UWP C++ solution. Verify the 0.76 template name in CI.' }
            Copy-Item -LiteralPath (Join-Path $Scaffold 'windows') -Destination (Join-Path $Desktop 'windows') -Recurse
            $Manifests = @(Get-ChildItem -LiteralPath 'windows' -Filter 'Package.appxmanifest' -Recurse)
            if ($Manifests.Count -ne 1) { throw 'Expected exactly one application package manifest.' }
            # UWP XAML loads packaged fonts through ms-appx, not Metro or system installation.
            $AppDirectory = $Manifests[0].DirectoryName
            $AppProjects = @(Get-ChildItem -LiteralPath $AppDirectory -Filter '*.vcxproj' -File)
            if ($AppProjects.Count -ne 1) { throw 'Expected one native application project beside the package manifest.' }
            $FontDestination = Join-Path $AppDirectory 'Assets\Fonts'
            New-Item -ItemType Directory -Path $FontDestination -Force | Out-Null
            [xml]$AppProject = Get-Content -LiteralPath $AppProjects[0].FullName -Raw
            $ContentGroup = $AppProject.CreateElement('ItemGroup', $AppProject.DocumentElement.NamespaceURI)
            foreach ($FontAsset in $FontAssets) {
                $Source = Join-Path $FontSource $FontAsset
                if (-not (Test-Path -LiteralPath $Source -PathType Leaf)) { throw "Missing bundled font asset: $FontAsset" }
                if ($FontAsset.EndsWith('.ttf')) {
                    $Bytes = [IO.File]::ReadAllBytes($Source)
                    if ($Bytes.Length -lt 12 -or [BitConverter]::ToString($Bytes, 0, 4) -cne '00-01-00-00') {
                        throw "Invalid TrueType font header: $FontAsset"
                    }
                } elseif ((Get-Content -LiteralPath $Source -Raw) -notmatch 'SIL OPEN FONT LICENSE Version 1\.1') {
                    throw 'The original font license is missing or invalid.'
                }
                Copy-Item -LiteralPath $Source -Destination (Join-Path $FontDestination $FontAsset)
                $Content = $AppProject.CreateElement('Content', $AppProject.DocumentElement.NamespaceURI)
                $Content.SetAttribute('Include', "Assets\Fonts\$FontAsset")
                $ContentGroup.AppendChild($Content) | Out-Null
            }
            $AppProject.DocumentElement.AppendChild($ContentGroup) | Out-Null
            $AppProject.Save($AppProjects[0].FullName)
            [xml]$Manifest = Get-Content -LiteralPath $Manifests[0].FullName -Raw
            $Manifest.Package.Identity.Version = "$Version.0"
            $Manifest.Package.Identity.Name = $Config.windowsIdentityName
            foreach ($Resource in $Manifest.Package.Resources.Resource) { $Resource.Language = 'fa-IR' }
            if ($Config.windowsPublisher) { $Manifest.Package.Identity.Publisher = $Config.windowsPublisher }
            foreach ($Family in $Manifest.Package.Dependencies.TargetDeviceFamily) { $Family.MinVersion = $Config.minimumWindowsVersion }
            $Manifest.Save($Manifests[0].FullName)
            New-Item -ItemType Directory -Path $Artifacts -Force | Out-Null
        }
        'Compile' {
            $Build = Get-MSBuild
            Invoke-Checked $Build @('windows\SmartDNS.sln', '/restore', '/m', '/nologo', "/p:Configuration=$Configuration", '/p:Platform=x64', '/p:WindowsTargetPlatformVersion=10.0.22621.0', "/p:WindowsTargetPlatformMinVersion=$($Config.minimumWindowsVersion)", '/p:AppxPackageSigningEnabled=false', '/p:GenerateAppxPackageOnBuild=false', "/bl:$Artifacts\native-build.binlog")
        }
        'Package' {
            if ($Configuration -ne 'Release') { throw 'Packaging requires the Release configuration.' }
            if ($Unsigned) {
                if ($Config.distributionMode -cne 'unsigned-artifact') { throw 'Unsigned packaging must be explicitly configured as unsigned-artifact.' }
            } else {
                if ($Config.distributionMode -cne 'signed' -or $env:GITHUB_REF_TYPE -ne 'tag') { throw 'Signed distribution requires signed mode and a release tag.' }
                if (-not $Config.windowsPublisher) { throw 'Set windowsPublisher to the exact trusted signing certificate subject in desktop/config.json.' }
                if (-not $env:WINDOWS_SIGNING_PFX_BASE64 -or -not $env:WINDOWS_SIGNING_PASSWORD) { throw 'Release signing secrets are required. Unsigned public releases are prohibited.' }
            }
            $Packages = Join-Path $Artifacts 'packages'
            New-Item -ItemType Directory -Path $Packages -Force | Out-Null
            $Build = Get-MSBuild
            Invoke-Checked $Build @('windows\SmartDNS.sln', '/restore', '/m', '/nologo', '/p:Configuration=Release', '/p:Platform=x64', '/p:WindowsTargetPlatformVersion=10.0.22621.0', "/p:WindowsTargetPlatformMinVersion=$($Config.minimumWindowsVersion)", '/p:AppxBundle=Never', '/p:UapAppxPackageBuildMode=SideloadOnly', '/p:GenerateAppxPackageOnBuild=true', '/p:AppxPackageSigningEnabled=false', "/p:AppxPackageDir=$Packages\", "/bl:$Artifacts\package-build.binlog")
            $Candidates = @(Get-ChildItem -LiteralPath $Packages -Recurse -File | Where-Object { $_.Extension -in @('.appx', '.msix') -and $_.FullName -notmatch '[\\/]Dependencies[\\/]' -and $_.Name -notmatch 'Test' })
            if ($Candidates.Count -ne 1) { throw 'Expected exactly one x64 application package, excluding framework dependencies.' }
            if (-not $Unsigned) {
            $SdkBin = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin\10.0.22621.0\x64\signtool.exe'
            if (-not (Test-Path -LiteralPath $SdkBin)) { throw 'Windows SDK 10.0.22621.0 signing tools missing on runner.' }
            $Pfx = Join-Path $env:RUNNER_TEMP ([guid]::NewGuid().ToString() + '.pfx')
            try {
                [IO.File]::WriteAllBytes($Pfx, [Convert]::FromBase64String($env:WINDOWS_SIGNING_PFX_BASE64))
                $Certificate = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($Pfx, $env:WINDOWS_SIGNING_PASSWORD, [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::EphemeralKeySet)
                try {
                    if ($Certificate.Subject -cne $Config.windowsPublisher -or -not $Certificate.HasPrivateKey) { throw 'Signing certificate does not match configured publisher or lacks a private key.' }
                } finally { $Certificate.Dispose() }
                Invoke-Checked $SdkBin @('sign', '/fd', 'SHA256', '/f', $Pfx, '/p', $env:WINDOWS_SIGNING_PASSWORD, '/tr', 'https://timestamp.digicert.com', '/td', 'SHA256', $Candidates[0].FullName)
                Invoke-Checked $SdkBin @('verify', '/pa', '/v', $Candidates[0].FullName)
            } finally { if (Test-Path -LiteralPath $Pfx) { Remove-Item -LiteralPath $Pfx -Force } }
            }
            $Archive = [IO.Compression.ZipFile]::OpenRead($Candidates[0].FullName)
            try {
                foreach ($FontAsset in $FontAssets) {
                    $Entry = $Archive.GetEntry("Assets/Fonts/$FontAsset")
                    if ($null -eq $Entry -or $Entry.Length -eq 0) { throw "Font asset missing from installation package: $FontAsset" }
                    $Stream = $Entry.Open()
                    $Hasher = [Security.Cryptography.SHA256]::Create()
                    try { $PackagedHash = [BitConverter]::ToString($Hasher.ComputeHash($Stream)).Replace('-', '') }
                    finally { $Stream.Dispose(); $Hasher.Dispose() }
                    if ($PackagedHash -cne (Get-FileHash -LiteralPath (Join-Path $FontSource $FontAsset) -Algorithm SHA256).Hash) {
                        throw "Packaged font asset differs from source: $FontAsset"
                    }
                }
                $Reader = [IO.StreamReader]::new($Archive.GetEntry('AppxManifest.xml').Open())
                try { [xml]$PackagedManifest = $Reader.ReadToEnd() } finally { $Reader.Dispose() }
                $Identity = $PackagedManifest.Package.Identity
                if ($Identity.Version -cne "$Version.0" -or $Identity.Name -cne $Config.windowsIdentityName -or
                    ((-not $Unsigned) -and $Identity.Publisher -cne $Config.windowsPublisher) -or $Identity.ProcessorArchitecture -cne 'x64') {
                    throw 'Packaged identity, publisher, architecture or version differs from centralized configuration.'
                }
                if ($Unsigned -and $null -ne $Archive.GetEntry('AppxSignature.p7x')) { throw 'An unsigned artifact unexpectedly contains a package signature.' }
            } finally { $Archive.Dispose() }
            if ($Unsigned) {
                $Output = Join-Path $Artifacts 'unsigned'
                New-Item -ItemType Directory -Path $Output -Force | Out-Null
                $Extension = $Candidates[0].Extension.TrimStart('.')
                Copy-Item -LiteralPath $Candidates[0].FullName -Destination (Join-Path $Output "SmartDNS-$Version-x64-UNSIGNED.$Extension")
                $Dependencies = @(Get-ChildItem -LiteralPath $Packages -Recurse -Directory -Filter 'Dependencies')
                if ($Dependencies.Count -gt 0) {
                    Compress-Archive -Path ($Dependencies | ForEach-Object { $_.FullName }) -DestinationPath (Join-Path $Output "SmartDNS-$Version-x64-dependencies.zip")
                }
                $Notice = @(
                    'UNSIGNED DEVELOPMENT ARTIFACT - NOT A TRUSTED INSTALLER',
                    "SmartDNS $Version x64. Source commit: $env:GITHUB_SHA",
                    'No signing certificate is required to produce this artifact.',
                    'Windows normally rejects installation of unsigned APPX/MSIX packages.',
                    'This artifact is for package inspection and controlled development only.',
                    'No Windows trust checks are disabled. No update manifest or public release is generated.',
                    'SHA-256 checksums detect file changes; they do not authenticate a publisher.'
                )
                [IO.File]::WriteAllLines((Join-Path $Output 'UNSIGNED-NOTICE.txt'), $Notice, [Text.UTF8Encoding]::new($false))
                $Checksums = Get-ChildItem -LiteralPath $Output -File | ForEach-Object { "$((Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant())  $($_.Name)" }
                [IO.File]::WriteAllLines((Join-Path $Output 'SHA256SUMS.txt'), [string[]]$Checksums, [Text.UTF8Encoding]::new($false))
                Write-Host 'Unsigned development artifact prepared. Public release and update metadata are disabled.'
                break
            }
            $Distribution = Join-Path $Artifacts 'distribution'
            New-Item -ItemType Directory -Path $Distribution -Force | Out-Null
            $Extension = $Candidates[0].Extension.TrimStart('.')
            $Filename = "SmartDNS-$Version-x64.$Extension"
            $Installer = Join-Path $Distribution $Filename
            Copy-Item -LiteralPath $Candidates[0].FullName -Destination $Installer
            # Include framework dependencies for first-time installation. Updates target the signed app package.
            $Zip = Join-Path $Distribution "SmartDNS-$Version-x64-dependencies.zip"
            $Dependencies = @(Get-ChildItem -LiteralPath $Packages -Recurse -Directory -Filter 'Dependencies')
            if ($Dependencies.Count -gt 0) { Compress-Archive -Path ($Dependencies | ForEach-Object { $_.FullName }) -DestinationPath $Zip }
            $Hash = (Get-FileHash -LiteralPath $Installer -Algorithm SHA256).Hash.ToLowerInvariant()
            $Metadata = [ordered]@{schemaVersion=1; version=$Version; channel='stable'; publishedAt=[DateTime]::UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fff'Z'"); architecture='x64';
                installerFilename=$Filename; installerUrl="https://github.com/$($Parts[0])/$($Parts[1])/releases/download/v$Version/$Filename";
                installerSize=(Get-Item -LiteralPath $Installer).Length; sha256=$Hash;
                releaseNotesUrl="https://github.com/$($Parts[0])/$($Parts[1])/releases/tag/v$Version";
                releaseNotes="SmartDNS $Version. See the release page for changes."; minimumWindowsVersion=$Config.minimumWindowsVersion; packagingType=$Extension}
            $Json = $Metadata | ConvertTo-Json
            [IO.File]::WriteAllText((Join-Path $Distribution "update-$Version-x64.json"), $Json, (New-Object Text.UTF8Encoding $false))
            [IO.File]::WriteAllText((Join-Path $Distribution 'update-stable-x64.json'), $Json, (New-Object Text.UTF8Encoding $false))
            $Checksums = Get-ChildItem -LiteralPath $Distribution -File | ForEach-Object { "$((Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant())  $($_.Name)" }
            [IO.File]::WriteAllLines((Join-Path $Distribution 'SHA256SUMS.txt'), [string[]]$Checksums, (New-Object Text.UTF8Encoding $false))
        }
    }
} finally { Pop-Location }
