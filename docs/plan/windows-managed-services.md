# Windows managed services (#28)

The development supervisor launches staged FastAPI, Express, and Next.js binaries as owned child processes. Start a private loopback PostgreSQL database before using this development path. Express applies its desktop migrations during startup.

```mermaid
flowchart TD
  D[Private loopback PostgreSQL ready] --> S[Electron reserves three loopback ports]
  S --> E[Start FastAPI and verify listener PID and health]
  E --> A[Start Express and verify listener PID and health]
  A --> U[Start Next.js and verify listener PID and discovery]
  U --> W[Install owner cookie and open study window]
  W --> X[Quit or unexpected child exit]
  X --> R[Stop UI, API, and embedding in reverse order]
```

Use the [Electron development entry](windows-electron-host.md) and set `DOZU_MANAGED_RUNTIME_ROOT` to a canonical staging directory, with `DOZU_DESKTOP_DATABASE_URL` pointing to the private development database. The stage contains these actual entry points:

| Component | Stage path |
| --- | --- |
| Node | `node/node.exe` |
| Express | `api/dist/index.js` with its production dependencies and `api/desktop-schema/000-base.sql` |
| Next.js | `web/apps/web/server.js` from the standalone desktop build |
| FastAPI | `embedding/python/python.exe` and `embedding/service/run.py` |
| Embedding model | `embedding/service/resources/model` |

The supervisor chooses ports and generates separate embedding and session bootstrap credentials. It checks that the launched Windows PID owns each listener before probing readiness. Port reservation is released before the child binds. A collision fails startup instead of adopting a different listener. [Windows TCP connection lookup](https://learn.microsoft.com/en-us/powershell/module/nettcpip/get-nettcpconnection)

FastAPI is asked to shut down through its authenticated endpoint. The current development version stops Node children through their process handles and does not yet drain jobs. PostgreSQL ownership, readiness and shutdown, Windows directory ACL checks, signed resource verification, logs, orphan process recovery, and installed launch remain open. Verify PID checks on Windows standard-user accounts before enabling the installed path.
