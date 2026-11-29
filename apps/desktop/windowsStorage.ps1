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

if ($env:DOZU_STORAGE_MODE -eq 'root') {
    $local = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
    if (!$local -or $local -notmatch '^[A-Za-z]:\\' -or
        ([IO.DriveInfo]::new([IO.Path]::GetPathRoot($local))).DriveType -ne 'Fixed') {
        throw 'Local AppData is not on a fixed Windows drive.'
    }
    Assert-PlainDirectory $local
    $vendor = [IO.Path]::Combine($local, 'Do-Zu')
    [void][IO.Directory]::CreateDirectory($vendor)
    Assert-PlainDirectory $vendor
    $root = [IO.Path]::Combine($vendor, 'Dozu')
    Ensure-PrivateDirectory $root
    [Console]::WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($root)))
} elseif ($env:DOZU_STORAGE_MODE -eq 'directory') {
    Ensure-PrivateDirectory $env:DOZU_STORAGE_DIRECTORY
} else {
    throw 'Invalid desktop storage operation.'
}
