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
  R --> Z[Confirm ownership and stop PostgreSQL]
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

```mermaid
flowchart LR
  T[Try TCP loopback connection without sending data] -->|Listening| P[Check Windows listener PID]
  T -->|Port closed| R[Wait and retry within deadline]
  P -->|Owned by managed child| H[Send service health request]
  P -->|PID mismatch| R
  H -->|Ready| S[Start next service]
  H -->|Unready| R
```

The supervisor checks for a listening socket before invoking PowerShell to look up its owner. This avoids repeated Windows process and port-table lookups while FastAPI imports the model dependencies or Express loads its modules. Per-service deadlines, process ownership checks, and authenticated FastAPI health probes still apply. The TCP check sends no application data or credentials.

FastAPI is asked to shut down through its authenticated endpoint. The current development version stops Node children through their process handles. The database stops last with `pg_ctl -m fast` after confirming the cluster PID matches the tracked child. A leftover PID file blocks startup pending recovery review. Integrated supervisor validation, signed resource verification, job draining, logs, orphan process recovery, and installed launch remain open.

## Developer startup evidence

A profiled startup with repeated port-owner lookups reached the FastAPI deadline while Python was still importing model dependencies. A standalone model load and inference took 17.6 seconds. With the TCP check in place, two starts passed in the development stage using the pinned model and a disposable Unicode data directory. Both runs verified authenticated Vietnamese text embedding, owner bootstrap, generation, and local uploads. The second run replayed the saved generation result and streamed notes. FastAPI and PostgreSQL exited cleanly on both shutdowns.

On the first passing run, readiness resolved about 52 seconds after the Electron process started. FastAPI advanced to Express in about 11 seconds, and Express advanced to Next.js in about 28 seconds. These developer-stage timings include the test harness. Profile the Express entry point and migrations before measuring the installer build on the agreed minimum Windows hardware.

## Unicode provisioning evidence

On the Windows developer host, the hash-matched PostgreSQL 17.12 candidate accepted an ASCII relative password filename from a temporary directory containing Vietnamese characters. It reached the bootstrap phase, then its PostgreSQL child failed to access the cluster directory after the path’s characters were replaced with question marks. The disposable cluster was removed. This establishes that the relative password filename alone cannot fix first launch for Unicode Windows profiles. [PostgreSQL 17.12 initdb source](https://github.com/postgres/postgres/blob/REL_17_12/src/bin/initdb/initdb.c#L1542-L1593)
