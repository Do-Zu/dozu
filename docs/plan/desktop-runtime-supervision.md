# Desktop runtime supervision and first boot plan (#28, #33, #38)

Status: design plan. No complete managed desktop process stack or clean-machine acceptance is claimed by the current worktree.

## Prerequisites

- #12 supplies the Electron host and current-user Local AppData root.
- #29 supplies a local PostgreSQL bootstrap/migration contract. #30's PostgreSQL-backed BullMQ choice is settled; implement and review the provider/migration contract before starting desktop queue consumers.
- #8/#32/#38 supply reviewed Python/model, frontend, database, and native runtime resources.
- #40/#LOCAL-BOOTSTRAP supplies the local owner and profile provisioning contract.

## Lifecycle flow

```mermaid
flowchart TD
  INSTALL[Installer lays down signed immutable resources] --> LAUNCH[Electron starts]
  LAUNCH --> ROOT[Resolve user Local AppData and enforce ACL]
  ROOT --> UDATA[Set Electron userData to electron]
  ROOT --> SESS[Set Electron sessionData to browser/session]
  UDATA --> CHECK[Verify resource manifest and writable data root]
  SESS --> CHECK
  CHECK --> DB[Start private PostgreSQL and apply reviewed migrations]
  DB --> API[Start Express desktop profile with per-launch token]
  DB --> EMB[Start FastAPI desktop profile with per-launch token]
  API --> READY{All required health checks pass?}
  EMB --> READY
  READY -->|yes| UI[Open preserved Next.js UI]
  READY -->|no| ERR[Show actionable startup error and capture owned logs]
  UI --> STOP[Quit or restart requested]
  ERR --> STOP
  STOP --> DRAIN[Stop accepting work and drain/cancel managed jobs]
  DRAIN --> CHILDREN[Stop child services and DB in dependency order]
  CHILDREN --> EXIT[Exit Electron; preserve user data]
```

## Implementation sequence

1. The #12 host resolves `FOLDERID_LocalAppData`, passes the canonical `%LOCALAPPDATA%/Do-Zu/Dozu` root to the supervisor, and sets Electron `userData` to `<root>/electron` and `sessionData` to `<root>/browser/session` before renderer startup. This keeps localStorage, sessionStorage, and IndexedDB in app-owned storage; website browser storage is unchanged. The #28 supervisor provisions the same root and applies/verifies the current-user DACL before it starts any child process.
2. Verify installed resource manifest/checksums and refuse incomplete or mismatched runtime sets. Never write mutable files into the install directory.
3. Choose loopback ports safely, issue per-launch secrets, and pass a minimal environment to the PostgreSQL, Express, and FastAPI children.
4. Start PostgreSQL first, run versioned/restartable migrations, then start backend services. Readiness must use authenticated local probes and distinct timeouts.
5. Open the UI only after the required local API is ready. Keep the renderer sandboxed and expose only narrow host IPC.
6. On quit, stop accepting requests, drain/stop workers, terminate children with bounded graceful periods, and clean only instance-scoped temporary files after processes exit.
7. Define behavior for crash/relaunch, stale PID/lock files, port conflicts, corrupt resources, low disk, migration failure, and forced termination; logs must omit credentials.

## Acceptance evidence

- Ordinary clean Windows 10/11 users install and launch without Node, Python, PostgreSQL, Redis, Docker, WSL, admin setup, or runtime/model downloads.
- Process tree, selected ports, token isolation, readiness order, graceful shutdown, crash recovery, and restart persistence are captured on supported Windows baselines.
- Multiple OS users receive isolated roots and cannot access another user's data by default.
- The Windows DACL on the root is captured and checked for the current user's SID and only the minimum required system principals before any database, API, embedding, or Next.js child starts.
- Startup refuses tampered/missing runtime resources and reports recoverable failures without deleting user data.
- Website services continue to start through the existing website deployment path.

## Remaining decisions and implementation gates

- #30's desktop queue choice is recorded; supervise it through local PostgreSQL and keep website Redis out of the desktop process tree.
- Installer auto-update distribution is optional; local startup and data access cannot require a hosted update service.
- macOS and Linux supervision require separate native path, permission, process, and packaging evidence.
