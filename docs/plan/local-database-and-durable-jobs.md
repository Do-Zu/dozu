# Local database and desktop job state (#29, #30)

Status: implementation plan only. PostgreSQL/runtime research and isolated component experiments are not production integration, packaged-app proof, or issue completion.

## Goal and boundaries

Give each Windows desktop installation a private local PostgreSQL cluster for relational application records and PostgreSQL-backed BullMQ durable jobs/state. The 2026-11-14 user-authorized research decision, reaffirmed in the 2026-11-28 Windows-first amendment, selects this desktop queue path. The 2026-11-13 Redis-retention instruction applied to the #7 startup work; the existing website keeps its current database, Redis, and hosted runtime behavior. Share application source and contracts; do not share a database or Redis instance between website and desktop.

PostgreSQL is approved for desktop relational persistence by #29. `pgvector` is deferred. Do not run vector-dependent migrations or discard existing vector data; the retained PDF/YouTube reference flow still needs an explicitly reviewed extension-free storage/query path. Full-app backup/restore is deferred beyond v1; safe, restartable database upgrades remain required.

## Flow

```mermaid
flowchart LR
  subgraph Desktop[Windows desktop - per-user local services]
    E[Electron supervisor]
    UI[Existing Next.js UI]
    API[Express desktop profile]
    PG[Private local PostgreSQL]
    DATA[Per-user app data root]
    E -->|initialize, health-check, stop| PG
    E -->|start after dependencies are ready| API
    UI -->|localhost| API
    API -->|records, durable jobs, counters, owner settings, migrations| PG
    PG --> DATA
  end
  subgraph Website[Existing website deployment - unchanged]
    W[Next.js website]
    WA[Express website profile]
    WDB[Existing website database]
    WR[Existing website Redis]
    W --> WA
    WA --> WDB
    WA --> WR
  end
```

The diagram records PostgreSQL-backed desktop jobs/state and a separate, unchanged website Redis profile. The desktop must not connect to the website's Redis or database. Selection is an architectural decision; application migration and release acceptance remain open.

## Current state and decision reconciliation

- #29 is a P0/L Windows-first foundation task. The local planning manifest lists #5 source import, #34 data ownership, and #38 runtime closure as prerequisites. #34 has partial unverified path changes in the worktree; final path ownership, packaged runtime closure, database bootstrap, and application migrations remain open.
- #30 is the P0/XL aggregate task to migrate desktop Redis/BullMQ consumers to durable local adapters. Its GitHub body now records the approved personal-desktop exclusions and links six published task issues (#51–#56). Their Project #6 rows are Todo with priority, complexity, Phase 2, dependencies, and blockers recorded. The application migration remains unimplemented.
- The [Windows cache decision](../../planning/windows-cache/decision.md) records the user-authorized 11/14 research and selection of PostgreSQL-backed BullMQ for desktop. The [backend startup handoff](../../planning/toolchains/follow-ups/backend-startup-handoff.md) says to keep Redis during #7 startup work; it does not change the separate #30 desktop-state decision. Preserve website Redis behavior.
- PostgreSQL is the selected local database for desktop relational data under #29 and for durable queue state under #30. Isolated BullMQ/PostgreSQL component checks are research evidence, not completed application migration or clean-machine acceptance.
- The current repo has no completed local PostgreSQL bootstrap/migration integration or packaged desktop queue supervisor. GitHub issue labels and Project #6 tracking fields are live planning metadata, not implementation evidence.

## #30 executable task breakdown

The issue manifest retains #30 as the aggregate acceptance gate and maps six published `task` issues. All six are waiting for their declared prerequisites; no task is marked In Progress or represented as implemented.

| GitHub issue | Scope                                                                  | Priority / complexity | Prerequisites                        |
| ------------ | ---------------------------------------------------------------------- | --------------------- | ------------------------------------ |
| [#51](https://github.com/Do-Zu/dozu/issues/51) | PostgreSQL-backed BullMQ provider for desktop; website Redis preserved | P0 / L | #29, #3 |
| [#52](https://github.com/Do-Zu/dozu/issues/52) | Generation job execution, results, events, and restart recovery | P0 / L | #51, #29, #14 |
| [#53](https://github.com/Do-Zu/dozu/issues/53) | Persist schedule edits; cache disposable reads only | P1 / M | #51, #29, #14 |
| [#54](https://github.com/Do-Zu/dozu/issues/54) | Atomic, restart-safe desktop feature counters | P1 / M | #51, #29, #14 |
| [#55](https://github.com/Do-Zu/dozu/issues/55) | Provider quota windows/cooldowns with user-owned credentials | P1 / M | #51, #29, #31 |
| [#56](https://github.com/Do-Zu/dozu/issues/56) | Single-host process state for notification socket presence | P1 / M | #51, #14 |

Dependency order: #29 and #3 unblock `QUEUE-PROVIDER`; the provider task unblocks the five consumer tasks. `LOCAL-BOOTSTRAP` depends on `QUEUE-PROVIDER`, not aggregate #30, so owner setup can proceed without creating a dependency cycle. #30 closes only after all six tasks and website Redis non-regression evidence pass.

## Prerequisites

- #5 imported source is the baseline for API, migration, and repository behavior.
- #34 defines the canonical per-user data root, ownership manifest, permissions, and safe paths before a cluster is initialized.
- #38 supplies reviewed Windows x64 PostgreSQL runtime artifacts, native dependencies, licenses, checksums, and provenance. Desktop Redis is not part of the selected stack; website Redis remains in its hosted profile. No end-user Node.js, PostgreSQL, Redis, Docker, or WSL setup is allowed.
- #3 source audit provides the inventory of relational repositories, migrations, Redis/BullMQ consumers, and existing website profiles.
- #28 later owns process ordering, readiness, crash recovery, and shutdown. This plan defines database/job contracts that #28 must supervise; it does not implement the supervisor.

## Source audit: pgvector boundary for #29

The extension-free desktop schema/query path is not implemented. Preserve the current website model and migration history while evaluating a separate desktop representation for the existing 384-value PDF/YouTube semantic-reference flow.

```mermaid
flowchart LR
  HIST[20 byte-preserved legacy SQL migrations] --> M13[0013 creates embeddings.embedding vector(384) and HNSW]
  M13 --> REVIEW[Do not apply vector-dependent SQL to a fresh desktop cluster]
  API[FastAPI returns normalized 384-value embeddings] --> STORE[Choose and version an extension-free desktop representation]
  STORE --> QUERY[Implement bounded cosine ranking with topic/owner filters]
  QUERY --> PROOF[Prove value shape, topK/ties, parity, restart persistence, quality, and scale]
  PROOF --> MIGRATE[Adopt only after evidence and a restartable migration]
  WEBSITE[Existing website pgvector model/query] --> PRESERVE[Keep website schema and behavior unchanged]
```

Source evidence:

- `planning/source-import/legacy-migrations/0013_numerous_big_bertha.sql` creates `embeddings.embedding vector(384)`, the HNSW `vector_cosine_ops` index, and a B-tree topic index. The archived migration files contain no `CREATE EXTENSION` statement; the original setup therefore relied on extension provisioning outside this migration file.
- `apps/api/src/models/embedding/embedding.model.ts` declares the Drizzle vector column and HNSW index. `apps/api/src/repositories/embedding/embedding.repo.ts` contains two inline `<=>` cosine-distance queries: the used topic-filtered method and a global method with no current caller. Keep the latter unadopted in desktop until its use and isolation contract are resolved.
- `apps/api/src/services/embedding/v1/BaseEmbeddingStrategy.ts` calls the topic-filtered query after the `PdfFileEmbeddingStrategy` and `YoutubeEmbeddingStrategy` ingestion paths. `apps/api/src/utils/pgvector.ts` also emits `::vector` and `<=>`, but the current source search finds no callers of those helpers.
- `apps/api/drizzle.config.ts` points generated migrations at `apps/api/drizzle`; that directory is absent in this worktree. The 20 byte-preserved SQL files remain under the source-import archive, not an active desktop migration set.
- The v1 scope and #29 planning issue keep PostgreSQL, defer pgvector, and retain 384-dimension semantic retrieval; `resources/manifests/scope.json` also preserves the 384-vector contract. PostgreSQL arrays/JSONB plus application-side cosine remains a candidate only. No desktop storage or ranking choice is accepted until the proof node above covers owner/topic isolation, exact vector shape, ordering/topK/ties, restart persistence, English/Vietnamese retrieval quality, and the accepted scale/resource budget.

## Windows `initdb` secret-file path gate

The recorded PostgreSQL 17.12 Windows probe failed before touching application/user data because `initdb` could not open its `--pwfile` path containing Vietnamese characters. In PostgreSQL 17.12, `get_su_pwd()` opens the password file with narrow `fopen(pwfilename, "r")`; Microsoft documents that Windows narrow `fopen` paths use the ANSI code page and `_wfopen` is its wide-character counterpart. A Windows-only `_wfopen` adaptation is therefore a plausible path-handling candidate, but it would need a reviewed conversion from PostgreSQL's path encoding to UTF-16 and a reproducible patched PostgreSQL build. It would not solve secret protection: PostgreSQL 17.12 explicitly skips password-file permission checks on Windows, so any selected route still needs a restrictive DACL. `--pwprompt` reads from a terminal, so it is not an unattended supervisor input mechanism. PostgreSQL's 2025 Windows report describes the same non-ASCII `%TEMP%` failure and reports that the ASCII `C:\Windows\Temp` path worked. Sources: [PostgreSQL 17.12 `get_su_pwd`](https://github.com/postgres/postgres/blob/REL_17_12/src/bin/initdb/initdb.c#L1542-L1593) and [Microsoft `fopen`/`_wfopen`](https://learn.microsoft.com/en-us/cpp/c-runtime-library/reference/fopen-wfopen?view=msvc-170).

Candidate A — stock PostgreSQL with a protected ASCII temporary file (unverified):

1. Keep PostgreSQL cluster, WAL, and durable files under the Unicode-capable per-user data root. Do not move user data to a short/ASCII path to work around the password-file defect.
2. Resolve an ASCII-only local temporary parent and create a dedicated app directory scoped to the current user's SID. For each launch, create a unique per-launch instance directory and password file exclusively. Apply and verify protected DACLs for the current user and required system principals before writing the secret; reject reparse paths and never use a shared readable file. Record the exact external path in the #34 manifest before adopting this route.
3. Invoke `initdb --pwfile=<temporary-path>`; keep the password out of process arguments, environment variables, logs, and diagnostics. Remove the password file and exact per-launch directory after normal success or failure. After a supervisor crash, enumerate only per-launch children beneath the exact SID-scoped app directory; verify ownership and ACL and confirm no managed initdb child remains before removing stale files. Never sweep or delete unrelated temp files.
4. Prove standard-user creation, verified DACLs, normal cleanup, forced supervisor/child termination, restart recovery, and uninstall cleanup on Windows 10 22H2 and Windows 11. If no approved ASCII-resolvable path is secure and available, fail closed with an actionable error; never fall back to a broadly readable secret file or unauthenticated loopback database.

Host-only ACL read — 2026-11-29 (not acceptance): a read-only inspection resolved `%SystemRoot%\\Temp` to ASCII `C:\\WINDOWS\\Temp`, which exists and is owned by `NT AUTHORITY\\SYSTEM`. `BUILTIN\\Users` has `CreateFiles`, `CreateDirectories`, and `Traverse`; `CREATOR OWNER` inherits `FullControl`; `SYSTEM` and `Administrators` have `FullControl`. This suggests the candidate parent exists on this developer host, but it does not prove restrictive-DACL creation, standard-user behavior in a packaged app, or clean Windows 10/11 behavior. No file or directory was created. The target proof remains mandatory.

The temp secret is an app-managed transient outside the durable cluster root if Candidate A is adopted; record its exact scope, DACL, lifetime, startup recovery, and cleanup behavior in the #34 ownership manifest before implementation. Per-launch instance IDs are not stable across restarts, so recovery must use bounded enumeration under the dedicated SID-scoped `postgres-initdb` directory rather than trying to reconstruct a prior launch's ID.

Candidate B — patched Windows path handling (unverified): change only the pinned PostgreSQL `initdb` password-file open to convert its path encoding to UTF-16 and use a wide-path API such as `_wfopen`; keep the transient password file below the #34-owned root so #28's DACL applies, under `tmp/postgres-initdb/<per-launch-instance-id>/`. Prove the exact compiler/runtime ABI, source patch, reproducible binary, license/provenance, and compatibility with the shipped PostgreSQL build. The custom patch adds maintenance on each PostgreSQL security/minor update. The file still needs an exclusive create, a restrictive DACL, secret-free diagnostics, and cleanup after success, failure, crash recovery, and uninstall. Remove the file and exact per-launch directory after initdb success or failure. After forced termination, recovery must enumerate only children under the exact app-owned `tmp/postgres-initdb` directory and confirm no managed `initdb` process remains before cleanup. The candidate must not weaken the loopback database authentication model. This does not pass the Unicode/path acceptance: the complete initialization must still succeed with the actual per-user Unicode data root and paths containing spaces. References: [recorded probe](../../planning/windows-cache/postgres-unicode-path-probe.json), [PostgreSQL 17.12 `initdb` options](https://www.postgresql.org/docs/17/app-initdb.html#APP-INITDB-OPTIONS), [PostgreSQL 17.12 source](https://github.com/postgres/postgres/blob/REL_17_12/src/bin/initdb/initdb.c), and [PostgreSQL Windows Unicode password-path report](https://www.postgresql.org/message-id/CAB1XC2Lw8_zTa=v2Rxu=hRik1vbTgk0yfC-PT1eODWjHuhgbMg@mail.gmail.com).

## Recommended proof order (not yet selected for release)

Prove Candidate A first because it keeps the pinned upstream PostgreSQL binaries unmodified; this reduces binary maintenance while directly testing whether a private ASCII-only temp location can meet access-control and cleanup requirements on clean standard-user Windows targets. Candidate B is the fallback to assess if no supported system temp location can satisfy those requirements. This recommendation chooses only the order of investigation; neither route is approved for shipping until its full DACL, Unicode-root, crash-recovery, and resource/provenance evidence passes.

## Ordered implementation

1. **Define desktop PostgreSQL ownership.** Pin the supported Windows x64 PostgreSQL major and exact resource set from #38. Put the cluster and mutable PostgreSQL state below the #34 per-user data root; keep binaries read-only in the installed resource tree. Generate unique per-install credentials and bind only to loopback. Do not install a machine-wide service.
2. **Inventory schema and migrations.** Map Drizzle entities, seed data, foreign keys, extensions, historical migration hashes, vector types/operators, and startup consumers. Preserve migration history. Mark website-only schema/bootstrap behavior separately from the extension-free desktop bootstrap; never silently rewrite the website's migration path.
3. **Build private cluster bootstrap.** Initialize a first-run cluster with non-admin permissions, a generated local password, a collision-safe port, restrictive file permissions, and actionable failures for low disk, denied access, or corrupt partial initialization. Reopen an existing user's cluster on later launches; never overwrite it on restart.
4. **Add an explicit desktop schema profile.** Apply reviewed, versioned, extension-free migrations and required local seeds atomically or through restartable steps. Create the local owner/role and feature defaults through #40's contract, without importing website identities or subscription state. Keep any change to the shared website profile behavior-neutral.
5. **Implement the PostgreSQL-backed BullMQ adapter.** Use the reviewed backend candidate, bounded connection pools, version guards, and explicit BullMQ migrations. Before removing desktop Redis consumers, account for persisted jobs, retries, schedules, counters, results, and in-flight work. Never use a remote service or replace durable state with an in-memory map.
6. **Integrate the Express desktop profile.** Make PostgreSQL-backed jobs explicit for desktop and fail closed if desktop tries to connect to website/cloud endpoints. Ensure website startup still selects its existing database and Redis providers. Avoid eager construction of the wrong profile's clients.
7. **Hand off lifecycle to #28.** Start PostgreSQL, validate readiness, apply migrations/seeds, start and validate the Express desktop API, then permit requests. On shutdown/update, stop API/workers before PostgreSQL. Record process identity and recover interrupted first boot without deleting user data.
8. **Verify the end-to-end persistence boundary.** Exercise the same local owner across restart, one database-backed mutation and readback, and queued/retried job persistence and restart recovery. Confirm desktop services do not connect to remote Do-Zu endpoints and website smoke evidence still targets its original providers.

## Acceptance evidence

- On a clean supported Windows x64 user account, install and first-run setup require no manually installed Node.js, Python, PostgreSQL, Redis, Docker, WSL, or developer tools.
- PostgreSQL binaries, native libraries, licenses, versions, and digests are recorded; launch logs show the correct per-user data root and no writes to the installed resource tree.
- PostgreSQL binds only to loopback, uses app-owned credentials/configuration, does not collide with another OS user's instance, and fails with clear diagnostics when a port or required path is unavailable.
- A fresh desktop cluster applies the reviewed extension-free schema once; rerun/restart is safe and preserves the local owner, settings, and records. The desktop path has no required pgvector type/operator/HNSW dependency.
- PostgreSQL-backed BullMQ passes desktop runtime, persistence, retry/recovery, compatibility, resource, and local-only acceptance evidence before #30 closes.
- Website profile startup and representative database/Redis behavior remain unchanged. No website process is redirected to desktop-local state, and no desktop process connects to website Redis or remote state.
- Record process startup order/readiness, restart, interrupted initialization, clean shutdown, permissions, Unicode/space paths, low-disk and port-conflict behavior for #28/#33/#38. Full-app backup/restore is not a v1 gate; data-safe upgrades are.

## Unresolved decisions and scope gates

- **Persisted queue-data import:** which jobs, repeatable schedules, counters, retries/results, and in-flight work need migration, and how will compatibility and idempotent recovery be proven before desktop Redis is removed?
- **Database schema boundary:** which existing extensions and vector consumers are website-only, and which extension-free query/storage adaptation will preserve PDF/YouTube reference semantics? Evaluate before adopting; do not infer that `pgvector` deferral also defers semantic reference retrieval.
- **One-time data import:** no website-account or cloud-database migration is implied by this plan. Confirm separately whether the desktop needs an explicit user-initiated import of existing website data; no ongoing synchronization is proposed.
- **#30 tracking:** the GitHub parent scope and six task links are published, and the child tasks are in Project #6 with their planning fields. This metadata does not prove the application migration; #29 and the task-specific prerequisites still gate implementation.

## Related plans

- [Windows data ownership (#34)](windows-data-ownership.md)
- [Local owner profile (#40)](local-owner-profile.md)
- [Desktop host adapters and service lifecycle (#12/#15)](desktop-host-adapters.md)
- [Monorepo/cache decision and Redis research](../../planning/windows-cache/decision.md)
