# Windows managed services (#28)

The development supervisor launches staged PostgreSQL, FastAPI, Express, and Next.js binaries as owned child processes. The [first-launch provisioning step](windows-postgresql-provisioning.md) initializes and secures the database before it starts. Express applies its desktop migrations during startup.

```mermaid
flowchart TD
  P[Provisioned private PostgreSQL cluster] --> D[Start PostgreSQL and verify PID and readiness]
  D --> S[Electron starts services on reserved loopback ports]
  S --> E[Start FastAPI and verify listener PID and health]
  E --> A[Start Express and verify listener PID and health]
  A --> U[Start Next.js and verify listener PID and discovery]
  U --> W[Install owner cookie and open study window]
  W --> X[Quit or unexpected child exit]
  X --> R[Stop UI, API, and embedding in reverse order]
```

Use the [Electron development entry](windows-electron-host.md) and set `DOZU_MANAGED_RUNTIME_ROOT` to a canonical staging directory. The normal path automatically creates or reuses the private PostgreSQL cluster. For development with an existing loopback database, supply `DOZU_DESKTOP_DATABASE_URL` with its real port. Setting `DOZU_DESKTOP_MANAGE_POSTGRES=1` with that URL instead uses those credentials while launching the existing cluster from the app's data root on a fresh port.

The stage contains these entry points:

| Component | Stage path |
| --- | --- |
| Node | `node/node.exe` |
| PostgreSQL | `postgresql/bin/postgres.exe`, `initdb.exe`, `pg_ctl.exe`, `pg_isready.exe`, and the remaining PostgreSQL runtime |
| Express | `api/dist/index.js` with its production dependencies and `api/desktop-schema/000-base.sql` |
| Next.js | `web/apps/web/server.js` from the standalone desktop build |
| FastAPI | `embedding/python/python.exe` and `embedding/service/run.py` |
| Embedding model | `embedding/service/resources/model` and `embedding/service/packaging/model-manifest.json` |

The supervisor chooses ports and generates separate embedding and session bootstrap credentials. It checks that the launched Windows PID owns each listener before probing readiness. Port reservation is released before the child binds. A collision fails startup instead of adopting a different listener. [Windows TCP connection lookup](https://learn.microsoft.com/en-us/powershell/module/nettcpip/get-nettcpconnection)

FastAPI is asked to shut down through its authenticated endpoint. The current development version stops Node children through their process handles. The database stops last with `pg_ctl -m fast` after confirming the cluster PID matches the tracked child. A leftover PID file blocks startup pending recovery review. Integrated supervisor validation, signed resource verification, job draining, logs, orphan process recovery, and installed launch remain open.

## Unicode provisioning evidence

On the Windows developer host, the hash-matched PostgreSQL 17.12 candidate accepted an ASCII relative password filename from a temporary directory containing Vietnamese characters. It reached the bootstrap phase, then its PostgreSQL child failed to access the cluster directory after the path’s characters were replaced with question marks. The disposable cluster was removed. This establishes that the relative password filename alone cannot fix first launch for Unicode Windows profiles. [PostgreSQL 17.12 initdb source](https://github.com/postgres/postgres/blob/REL_17_12/src/bin/initdb/initdb.c#L1542-L1593)
