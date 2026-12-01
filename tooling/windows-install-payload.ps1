param(
    [Parameter(Mandatory = $true)][string] $InstallDirectory,
    [Parameter(Mandatory = $true)][version] $Version,
    [Parameter(Mandatory = $true)][string] $Extractor,
    [Parameter(Mandatory = $true)][string] $Archive,
    [Parameter(Mandatory = $true)][string] $Uninstaller,
    [Parameter(Mandatory = $true)][string] $License,
    [switch] $RegisteredInstall
)

$ErrorActionPreference = 'Stop'
$install = [IO.Path]::GetFullPath($InstallDirectory)
$parent = [IO.Path]::GetDirectoryName($install)
if ($install -ne $InstallDirectory -or $install -notmatch '^[A-Za-z]:\\' -or
    [IO.Path]::GetFileName($install) -ne 'Dozu' -or
    [IO.DriveInfo]::new([IO.Path]::GetPathRoot($install)).DriveType -ne 'Fixed') {
    throw 'Invalid Dozu install location.'
}
for ($directory = [IO.DirectoryInfo]::new($parent); $null -ne $directory; $directory = $directory.Parent) {
    if (!$directory.Exists -or ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Invalid or redirected installation parent directory.'
    }
}

$staging = Join-Path $parent 'Dozu.new'
$previous = Join-Path $parent 'Dozu.old'
$markerName = '.dozu-setup'
$markerText = 'Dozu Windows installer v1'

function Assert-PlainEntry([string] $path, [bool] $directory) {
    $attributes = [IO.File]::GetAttributes($path)
    if (($attributes -band [IO.FileAttributes]::ReparsePoint) -or
        ([bool]($attributes -band [IO.FileAttributes]::Directory) -ne $directory)) {
        throw 'An installation entry is redirected or has the wrong type.'
    }
}

function Assert-NoRedirections([IO.DirectoryInfo] $directory) {
    foreach ($entry in $directory.EnumerateFileSystemInfos()) {
        if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'An installation entry is redirected.' }
        if ($entry -is [IO.DirectoryInfo]) { Assert-NoRedirections $entry }
    }
}

function Has-SetupMarker([string] $directory) {
    Assert-PlainEntry $directory $true
    $marker = Join-Path $directory $markerName
    if (!(Test-Path -LiteralPath $marker)) { return $false }
    Assert-PlainEntry $marker $false
    return [IO.File]::ReadAllText($marker) -ceq $markerText
}

function Write-SetupMarker([string] $directory) {
    if (Has-SetupMarker $directory) { return }
    $marker = Join-Path $directory $markerName
    $file = [IO.File]::Open($marker, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
    try {
        $bytes = [Text.Encoding]::ASCII.GetBytes($markerText)
        $file.Write($bytes, 0, $bytes.Length)
    } finally { $file.Dispose() }
}

function Remove-OwnedInstallState([string] $directory) {
    if ($directory -notin @($staging, $previous) -or !(Has-SetupMarker $directory)) {
        throw 'The temporary installation directory has no Dozu setup marker.'
    }
    Assert-NoRedirections ([IO.DirectoryInfo]::new($directory))
    foreach ($entry in [IO.DirectoryInfo]::new($directory).EnumerateFileSystemInfos()) {
        if ($entry.Name -ceq $markerName) { continue }
        if ($entry -is [IO.DirectoryInfo]) { [IO.Directory]::Delete($entry.FullName, $true) }
        else { [IO.File]::Delete($entry.FullName) }
    }
    [IO.File]::Delete((Join-Path $directory $markerName))
    [IO.Directory]::Delete($directory)
}

function Get-InstalledVersion([string] $directory) {
    Assert-PlainEntry $directory $true
    foreach ($name in @('resources', 'resources/app')) { Assert-PlainEntry (Join-Path $directory $name) $true }
    foreach ($name in @('Dozu.exe', 'resources/distribution-manifest.json', 'resources/app/package.json')) {
        Assert-PlainEntry (Join-Path $directory $name) $false
    }
    $metadata = Get-Content -LiteralPath (Join-Path $directory 'resources/app/package.json') -Raw | ConvertFrom-Json
    if ($metadata.name -ne '@dozu/desktop' -or $metadata.version -notmatch '^\d+\.\d+\.\d+$') {
        throw 'Invalid installed Dozu application metadata.'
    }
    return [version] $metadata.version
}

function Assert-DozuClosed {
    if (Get-Process -Name Dozu -ErrorAction SilentlyContinue) { throw 'Close Dozu before installing.' }
}

Assert-DozuClosed
if (Test-Path -LiteralPath $previous) {
    if (!(Has-SetupMarker $previous)) { throw 'The previous installation directory is unrecognized.' }
    if (!(Test-Path -LiteralPath $install)) {
        $null = Get-InstalledVersion $previous
        [IO.Directory]::Move($previous, $install)
    } else {
        if (!(Has-SetupMarker $install)) { throw 'Cannot recover an unrecognized installation.' }
        $null = Get-InstalledVersion $install
        Remove-OwnedInstallState $previous
    }
}

if (Test-Path -LiteralPath $install) {
    if (!(Has-SetupMarker $install) -and !$RegisteredInstall) { throw 'The installation path is already in use.' }
    if ((Get-InstalledVersion $install) -gt $Version) { throw 'An older version cannot replace this installation.' }
}
if (Test-Path -LiteralPath $staging) { Remove-OwnedInstallState $staging }

[void][IO.Directory]::CreateDirectory($staging)
Write-SetupMarker $staging
try {
    & $Extractor x -y "-o$staging" $Archive
    if ($LASTEXITCODE -ne 0 -or (Get-InstalledVersion $staging) -ne $Version) { throw 'The staged Dozu version is incomplete.' }
    [IO.File]::Copy($Uninstaller, (Join-Path $staging 'Uninstall.exe'))
    [IO.File]::Copy($License, (Join-Path $staging 'Installer-7Zip-License.txt'))
    Assert-DozuClosed
    if (Test-Path -LiteralPath $install) {
        Write-SetupMarker $install
        [IO.Directory]::Move($install, $previous)
    }
    try { [IO.Directory]::Move($staging, $install) }
    catch {
        if (!(Test-Path -LiteralPath $install) -and (Test-Path -LiteralPath $previous)) {
            [IO.Directory]::Move($previous, $install)
        }
        throw
    }
} catch {
    if (Test-Path -LiteralPath $staging) { Remove-OwnedInstallState $staging }
    throw
}

if (Test-Path -LiteralPath $previous) {
    try { Remove-OwnedInstallState $previous }
    catch { exit 2 }
}
