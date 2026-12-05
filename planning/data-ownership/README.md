# DoZu Desktop data ownership — issue #34

**Status:** proposed Windows v1 path and ownership contract. This document defines intended ownership and cleanup; it does not claim the packaged app, supervisor, or uninstaller already enforces it.

## Windows v1 root

Use one per-Windows-account, non-roaming root:

**%LOCALAPPDATA%\Do-Zu\Dozu**

Resolve it from the user's Local AppData known folder, not by assuming the profile path. Electron's default userData on Windows follows appData, which is normally %APPDATA%; that can roam. Set Electron userData beneath this local root and set sessionData to a separate browser/session directory before app-ready. This keeps Chromium cache, cookies, local storage, and IndexedDB inside the app's ownership boundary without mixing them with business files. [Electron app paths](https://www.electronjs.org/docs/latest/api/app), [Windows known folders](https://learn.microsoft.com/en-us/windows/win32/shell/knownfolderid)

The Electron main process resolves the root once and passes its canonical absolute path as DOZU_DATA_DIR to the Express and embedding child processes. Do not make the installer directory writable. Keep the website deployment behavior unchanged: when DOZU_DATA_DIR is not set, the current API continues to use its existing working-directory default.

The current API path config supports DOZU_DATA_DIR plus legacy directory overrides, but it only resolves paths lexically. Desktop mode still needs canonical containment checks for traversal, symlinks, and Windows reparse points before creating or opening a path.

macOS and Linux are **later expansion targets, not Windows v1 acceptance**. Proposed roots for future native work are ~/Library/Application Support/Do-Zu/Dozu on macOS and $XDG_DATA_HOME/dozu (fallback ~/.local/share/dozu) on Linux. Their app-sandbox, permission, and cleanup behavior must be validated on native hosts before those paths become supported-release claims.

## Owned layout

The machine-readable inventory is [manifest.json](manifest.json). All paths below are relative to the Windows data root.

| Relative path | Owner and contents | Lifecycle |
| --- | --- | --- |
| database/cluster | Per-user PostgreSQL cluster, including WAL | Durable; back up with a consistent PostgreSQL backup, never by copying a live cluster |
| files/uploads | Uploaded and retained source materials, owned by Express | Durable and included in backups |
| files/generated | Retained generated content and conversion results | Durable and included in backups |
| files/conversion/incoming | Inputs staged by conversion jobs | Temporary; remove only after the owning job finishes |
| files/conversion/outgoing | Conversion output staging | Temporary until promoted into files/generated |
| logs | Supervisor, API, PostgreSQL, embedding, and updater logs | App-owned; rotate under a limit chosen by implementation and redact credentials |
| cache | Rebuildable UI/provider/model cache | Disposable; never the source of truth |
| electron | Electron userData and non-secret app preferences | App-owned; delete only on explicit delete-data choice |
| browser/session | Electron cookies, local storage, IndexedDB, and session state | App-owned; delete only on explicit delete-data choice |
| tmp/<instance-id> | Per-instance scratch files and sockets | Remove only after its process is stopped |
| backups | App-created consistent backup sets | Retain unless the user deletes them or selects delete-data on uninstall |
| updates/staging | Verified update and rollback staging | Keep while an update or recovery operation owns it |
| Windows Credential Manager | DoZu Desktop-scoped provider/bootstrap secrets | External to filesystem; remove only app-scoped entries after explicit delete-data choice |

Accounts, user settings, study progress, and durable queue metadata belong in PostgreSQL. The desktop Redis replacement decision proposes PostgreSQL-backed durable jobs and bounded process-local cache; that behavior is not implemented yet and remains #30 work. File rows store canonical relative paths, not arbitrary filesystem paths.

The baseline embedding model, PostgreSQL/Node/Python executables, converters, browser shell, fonts, and other release resources belong under the read-only installed resource root provided by Electron. Required runtime assets must be bundled and integrity-checked; a cache is never their only copy and startup must not download replacements.

For the existing API runtime path config, desktop should set DOZU_DATA_DIR to this root and pass relative overrides such as logs/api, files/uploads, files/conversion/incoming, and files/conversion/outgoing. Confirm and reconcile every actual writer before declaring the inventory complete. The external system-browser profile and user-selected import/export destinations are not owned by this app. The app may access an external path only for the explicit user operation and must never include it in uninstall cleanup.

## Access and path rules

- Create owned directories under the current Windows user account. Apply an ACL that grants the current user's SID access and the minimum required Windows service principals. Verify effective ACLs in the native installer task.
- Keep installed resources read-only for the ordinary user. If the data root cannot be written, stop with a clear recovery message; never fall back to the install directory or the current working directory.
- Canonicalize the root and existing path ancestors. Reject traversal, absolute overrides outside the root, links or reparse points escaping the root, and a path whose ownership changes between validation and use.
- Bind PostgreSQL and child-service endpoints to loopback. Do not grant LAN clients filesystem or direct database access; LAN classroom support uses the authenticated app service.
- Store provider secrets in Windows Credential Manager using DoZu Desktop-specific target names. Do not put secrets in plain settings, logs, or the installer.
- Handle Unicode and spaces in the user's profile and data paths. Report low disk, access denial, locked files, and partial cleanup accurately.

## Backup and uninstall

A backup must pair a consistent PostgreSQL snapshot with the files referenced by that snapshot, plus required settings and the manifest version. Exclude caches, temp files, active update staging, installed resources, and external user paths. Before upgrade or restore, calculate real staging space and retain a compatible rollback snapshot.

The uninstaller must offer **Keep data** and **Delete DoZu Desktop data**. Keep data is the safe default. Delete removes all manifest-owned files, local backups, and DoZu Desktop-scoped credentials after stopping owned services. It must not delete external exports, arbitrary user files, unrelated browser profiles, or other apps' credentials. Report any path it could not remove.

## Acceptance status and tracking correction

| #34 acceptance criterion | Evidence in this proposal | Still required |
| --- | --- | --- |
| Appropriate non-roaming per-user Windows path and separate immutable resources | Windows root and install/data boundary | Implement and verify in the packaged app |
| Inventory persistent and transient data locations | Manifest lists database/WAL, files, jobs, settings, browser, logs, cache, temp, models, backups, credentials, and update staging | Audit all current and future runtime writers |
| Ownership, permissions, canonical path boundaries | ACL and path validation rules | Enforce in the supervisor and API, then verify on a native Windows install |
| External exports distinguished from app-owned data | Explicit external path and cleanup rules | Verify backup and cleanup consumers honor the boundary |
| Storage information and machine-readable manifest | manifest.json | Expose actual path/size and make backup/uninstall consume the manifest |

The local planning snapshot lists #4 as a dependency of #34, but #34 can define the data root independently and #4's P4 embedding experiment needs fresh per-user paths. The #34 GitHub issue body has no dependency section. Correct the dependency direction in issue and board tracking: #34 should feed #4 P4 and unblock #8/#29, rather than wait for the entire #4 proof ticket. The previous #4 P4/P5 proof gaps remain release gates; this proposal does not mark them complete.

Related implementation gates: #8 (embedding resources), #18 (API file storage), #28 (service supervisor), #29 (PostgreSQL cluster/backups), #33 (first run), and #23 (read-only install resources).
