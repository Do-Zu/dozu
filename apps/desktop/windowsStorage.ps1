param([switch] $DeleteLocalData, [switch] $CheckUninstall)

$ErrorActionPreference = 'Stop'
$account = [Security.Principal.WindowsIdentity]::GetCurrent().User
$system = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$inherit = [Security.AccessControl.InheritanceFlags]::ContainerInherit -bor
           [Security.AccessControl.InheritanceFlags]::ObjectInherit

function Assert-PlainDirectory([string] $directory) {
    $cursor = [IO.DirectoryInfo]::new($directory)
    while ($null -ne $cursor) {
        if (!$cursor.Exists -or ($cursor.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'The desktop path contains a missing or redirected directory.'
        }
        $cursor = $cursor.Parent
    }
}

function Ensure-PrivateDirectory([string] $directory) {
    Assert-PlainDirectory ([IO.Path]::GetDirectoryName($directory))
    $acl = [Security.AccessControl.DirectorySecurity]::new()
    $acl.SetAccessRuleProtection($true, $false)
    $acl.SetOwner($account)
    foreach ($principal in @($account, $system)) {
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
            $principal, [Security.AccessControl.FileSystemRights]::FullControl, $inherit,
            [Security.AccessControl.PropagationFlags]::None,
            [Security.AccessControl.AccessControlType]::Allow))
    }
    [void][IO.Directory]::CreateDirectory($directory, $acl)
    Assert-PrivateDirectory $directory
}

function Assert-PrivateDirectory([string] $directory) {
    Assert-PlainDirectory $directory

    $actual = [IO.Directory]::GetAccessControl($directory)
    $owner = $actual.GetOwner([Security.Principal.SecurityIdentifier])
    $rules = @($actual.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
    if (!$actual.AreAccessRulesProtected -or $owner.Value -ne $account.Value -or $rules.Count -ne 2) {
        throw 'The desktop directory does not have the required owner and protected access list.'
    }
    $principals = @($rules | ForEach-Object { $_.IdentityReference.Value })
    if ($account.Value -notin $principals -or $system.Value -notin $principals) {
        throw 'The desktop directory is missing its required access principals.'
    }
    foreach ($rule in $rules) {
        if ($rule.IsInherited -or $rule.AccessControlType -ne 'Allow' -or
            $rule.FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl -or
            $rule.InheritanceFlags -ne $inherit -or $rule.PropagationFlags -ne 'None') {
            throw 'The desktop directory contains an unexpected access rule.'
        }
    }
}

function Get-LocalDataVendor {
    $local = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
    if (!$local -or $local -notmatch '^[A-Za-z]:\\' -or
        ([IO.DriveInfo]::new([IO.Path]::GetPathRoot($local))).DriveType -ne 'Fixed') {
        throw 'Local AppData is not on a fixed Windows drive.'
    }
    Assert-PlainDirectory $local
    return [IO.Path]::Combine($local, 'Do-Zu')
}

function Assert-InteractiveAccount {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class DozuWindowsSession {
    [DllImport("wtsapi32.dll", CharSet = CharSet.Unicode)]
    private static extern bool WTSQuerySessionInformation(IntPtr server, int session, int item, out IntPtr buffer, out int bytes);
    [DllImport("wtsapi32.dll")]
    private static extern void WTSFreeMemory(IntPtr buffer);
    public static string Query(int item) {
        IntPtr buffer;
        int bytes;
        if (!WTSQuerySessionInformation(IntPtr.Zero, -1, item, out buffer, out bytes))
            throw new InvalidOperationException("Cannot identify the interactive Windows account.");
        try { return Marshal.PtrToStringUni(buffer); }
        finally { WTSFreeMemory(buffer); }
    }
}
'@
    $userName = [DozuWindowsSession]::Query(5)
    $domainName = [DozuWindowsSession]::Query(7)
    if (!$userName -or !$domainName) { throw 'Cannot identify the interactive Windows account.' }
    $sessionAccount = [Security.Principal.NTAccount]::new($domainName, $userName)
    if ($sessionAccount.Translate([Security.Principal.SecurityIdentifier]).Value -ne $account.Value) {
        throw 'The uninstaller is running as a different Windows account.'
    }
}

function Assert-PlainTree([IO.DirectoryInfo] $directory) {
    Assert-PlainDirectory $directory.FullName
    foreach ($entry in $directory.EnumerateFileSystemInfos()) {
        if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw 'Local app data contains a redirected path.'
        }
        if ($entry -is [IO.DirectoryInfo]) { Assert-PlainTree $entry }
    }
}

function Remove-LocalData {
    Assert-InteractiveAccount
    $vendor = Get-LocalDataVendor
    if (!(Test-Path -LiteralPath $vendor)) { return }
    Assert-PlainDirectory $vendor
    $root = [IO.Path]::Combine($vendor, 'Dozu')
    $pending = [IO.Path]::Combine($vendor, 'Dozu.pending-delete')
    $lockPath = [IO.Path]::Combine($vendor, 'Dozu.deleting')
    $lock = [IO.FileStream]::new($lockPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::ReadWrite,
        [IO.FileShare]::Read, 4096, [IO.FileOptions]::DeleteOnClose)
    try {
        if (Get-Process -Name Dozu -ErrorAction SilentlyContinue) { throw 'Close Dozu before removing local data.' }
        if (Test-Path -LiteralPath $root) {
            if (Test-Path -LiteralPath $pending) { throw 'Both active and pending local profiles exist.' }
            Assert-PrivateDirectory $root
            Assert-PlainTree ([IO.DirectoryInfo]::new($root))
            if (Test-Path -LiteralPath ([IO.Path]::Combine($root, 'database', 'cluster', 'postmaster.pid'))) {
                throw 'The local database must shut down before removal.'
            }
            [IO.Directory]::Move($root, $pending)
        }
        if (Test-Path -LiteralPath $pending) {
            Assert-PrivateDirectory $pending
            Assert-PlainTree ([IO.DirectoryInfo]::new($pending))
            if (Test-Path -LiteralPath ([IO.Path]::Combine($pending, 'database', 'cluster', 'postmaster.pid'))) {
                throw 'The local database must shut down before removal.'
            }
            [IO.Directory]::Delete($pending, $true)
        }
    } finally { $lock.Dispose() }
}

if ($DeleteLocalData) {
    Remove-LocalData
} elseif ($CheckUninstall) {
    if (Get-Process -Name Dozu -ErrorAction SilentlyContinue) { throw 'Close Dozu before uninstalling.' }
} elseif ($env:DOZU_STORAGE_MODE -eq 'root') {
    $vendor = Get-LocalDataVendor
    [void][IO.Directory]::CreateDirectory($vendor)
    Assert-PlainDirectory $vendor
    if ((Test-Path -LiteralPath ([IO.Path]::Combine($vendor, 'Dozu.deleting'))) -or
        (Test-Path -LiteralPath ([IO.Path]::Combine($vendor, 'Dozu.pending-delete')))) {
        throw 'Complete the pending local data removal before launching Dozu.'
    }
    $root = [IO.Path]::Combine($vendor, 'Dozu')
    Ensure-PrivateDirectory $root
    [Console]::WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($root)))
} elseif ($env:DOZU_STORAGE_MODE -eq 'directory') {
    Ensure-PrivateDirectory $env:DOZU_STORAGE_DIRECTORY
} else {
    throw 'Invalid desktop storage operation.'
}
