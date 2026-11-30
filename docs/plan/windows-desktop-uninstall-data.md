# Windows uninstall data choice (#36)

Windows uninstall defaults to **Keep data**, including in silent mode. Interactive uninstall offers **Permanently delete local Dozu data for this Windows user** and asks for confirmation before starting. Declining confirmation returns to the choice page. Closing Dozu through its normal window shutdown lets the app stop the local services before uninstall.

```mermaid
flowchart TD
  U[Start Windows uninstall] --> K{Delete local data selected and confirmed}
  K -->|Keep| C[Require Dozu to be closed]
  K -->|Delete| I[Match the elevated account to the interactive Windows session]
  I --> V[Check private Local AppData ownership and reject redirected paths]
  V --> Q[Reject active Dozu processes and PostgreSQL PID marker]
  Q --> P[Move app profile to pending-delete and remove its tree]
  P -->|Complete| R[Remove installed application files]
  P -->|Locked or interrupted| F[Keep uninstall available for retry]
  C --> R
```

The removal target is the current account's fixed `%LOCALAPPDATA%\Do-Zu\Dozu` directory. The helper derives the location itself and checks that the token SID matches the Windows session account. With over-the-shoulder elevation under another account, the data removal path fails closed. The database, stored files, browser state, credentials under the root, caches, logs, and settings go with the owned profile. Files outside that profile, including exports saved elsewhere, are preserved. This is logical deletion. It cannot erase copies in system snapshots or guarantee forensic erasure. [Windows session lookup](https://learn.microsoft.com/en-us/windows/win32/api/wtsapi32/nf-wtsapi32-wtsquerysessioninformationw), [Windows directory deletion semantics](https://learn.microsoft.com/en-us/dotnet/api/system.io.directory.delete)

The helper checks the root's exact access rules and rejects reparse points. An exclusive marker prevents a new packaged launch while deletion is in progress. Once validated, the root moves to the fixed sibling `Dozu.pending-delete`. The host detects pending removal, so a partial failure cannot silently create a replacement workspace. Close anything using the files and retry Delete in the uninstaller. If a lock prevents the initial rename, the original data remains in place.

## Windows developer verification

Tests used disposable profiles inside the workspace. The helper preserved a neighboring file and an external export, refused a junction and a PostgreSQL PID marker, deleted the normal fixture, and accepted a repeat after successful deletion. A locked active root remained in place. A locked pending fixture blocked startup and was removed on retry after unlock. Workspace-only NSIS fixtures ran the default Keep path and the selected Delete path. The Delete fixture selected the branch directly so the test could run silently. Interactive cancellation, alternate-account elevation, reinstall, and clean Windows setup remain open.
