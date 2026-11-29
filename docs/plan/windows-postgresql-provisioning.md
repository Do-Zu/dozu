# First-launch PostgreSQL provisioning (#29, #34)

Electron resolves the current user's Windows Local AppData path, creates the Do-Zu data root, and checks that the root has a protected access list for the current Windows account and SYSTEM. An existing directory with a different owner, an unexpected access rule, or a redirected component fails the check before the application opens the workspace. The same rules protect the PostgreSQL and browser data directories.

```mermaid
flowchart TD
  R[Resolve and verify private Windows storage] --> C{Database cluster exists?}
  C -->|no| G[Generate password and save encrypted credential]
  G --> I[Run staged initdb with SCRAM and a protected temporary password file]
  I --> P[Remove password file and promote initialized cluster]
  C -->|yes| U[Read existing encrypted credential]
  P --> S[Supervisor starts private loopback PostgreSQL]
  U --> S
```

With a staged runtime and no `DOZU_DESKTOP_DATABASE_URL` override, Electron creates the PostgreSQL cluster automatically. The stage needs the UTF-8 build of `initdb.exe`, `postgres.exe`, and `pg_ctl.exe` described in [#38](https://github.com/Do-Zu/dozu/pull/58).

| Path under desktop data root | Purpose |
| --- | --- |
| `database/cluster` | Persistent, per-user PostgreSQL cluster. |
| `database/cluster.pending` | Initialization work. If a launch is interrupted, retain this directory for recovery and refuse to start another initializer. |
| `database/postgres-credential.bin` | Generated database credential encrypted by Electron safeStorage under the current Windows account. |
| `database/bootstrap/initdb.pw` | Temporary plaintext file under its own protected ACL. Removed after a normal initialization attempt. On a crash with a pending cluster, confirm the initializer has stopped before cleanup. |

The encrypted credential and cluster belong to the same Windows user and stay in the app-owned data root. Include both in uninstall's explicit Delete data option. [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage)

A developer-host probe used the actual provisioning module from Electron 45.2.3 and the source-built PostgreSQL 17.12 `initdb.exe`. It verified the directory ACLs, initialized a cluster under a Vietnamese path with spaces, and reused its encrypted credential. It found no plaintext file after initialization. The probe used a disposable directory. Integrated supervisor startup, recovery after a forced crash, installer ACLs and removal, and clean Windows 10 and 11 acceptance remain open.
