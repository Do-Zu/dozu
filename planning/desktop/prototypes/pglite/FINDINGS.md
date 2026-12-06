# Prototype: PGlite as Dozu's local database

**Question:** Can PGlite (PostgreSQL in WebAssembly, an npm package) be the Desktop App's database instead of a separate PostgreSQL server?

**Verdict: go, with conditions** (see the end). Decision recorded in `docs/adr/0008-pglite-is-the-local-database.md`.

Setup: Windows 11 developer machine (not a clean VM), Node 22.22. pglite 0.6.1 (reports PostgreSQL 19.0), pglite-socket 0.3.1, pglite-pgvector 0.1.1, pg-boss 12.41, and the app's drizzle-orm 0.41.0, drizzle-kit 0.30.6, pg 8.14.1. Data directory under `...\dữ liệu\Học viên\`. No app code changed.

## 1. Migrations (`01-migrate.mjs`, `01b-baseline.mjs`)

The app uses Drizzle (node-postgres, `src/models`); the 20 historical migration files exist only in the git-ignored `dozu-api-service/drizzle`.

| Run | OK | Failed |
|---|---|---|
| Historical chain, plain PGlite | 272 | 6 |
| Historical chain, with pglite-pgvector | 276 | 2 |

Errors:
- `0013#0` `[42704] type "vector" does not exist`: extension missing; fixed by loading pglite-pgvector (`0013#1-3` were knock-ons).
- `0002_tiresome_rockslide#0` `[42P07] relation "user_feature_usage_user_id_feature_id_reset_period_start_idx" already exists`: two migration files create the same index.
- `0007_superb_quasimodo#25` `[42830] there is no unique constraint matching given keys for referenced table "anki_settings"`: a foreign key runs before its unique index.

Both remaining failures are app migration bugs that native PostgreSQL would hit too. No PGlite feature gaps: enums, jsonb, arrays, serial, checks and HNSW indexes all applied.

Fresh baseline from today's models (official PGlite migrator): as generated it fails with the same 42830 error, because drizzle-kit emits all foreign keys before all indexes, and rolls back to 0 tables. With `unique_setting_user` moved before the foreign key it succeeds: 72 tables, 27 enums, first open 1.5 s, migrate 0.47 s, with vectors as either `real[]` or `vector(384)`. Output: `out/baseline/0000_desktop_baseline.sql`.

A fresh desktop schema should declare that index as a `unique()` table constraint and drop the ~35 class, plan, payment, auth and LLM key-pool tables, which also removes the `0002` bug.

## 2. Driver / ORM (`repos.ts`, `server.mjs`, `06-maxconn.mjs`)

The real topic, flashcard, quiz and schedule repositories were run through `@/libs/drizzleClient.lib` with tsx from `apps/api`: inserts with `returning`, relational `findFirst`, raw `sql` COUNT/CASE, enum casts, Vietnamese text, transaction commit and rollback, 10 parallel calls.

| Connection | Result |
|---|---|
| `drizzle-orm/pglite`, in process | 19/19 OK |
| pglite-socket server, `maxConnections` 10, unchanged node-postgres code | 19/19 OK, 2–20 ms per step |
| pglite-socket server, default `maxConnections=1`, pool of 10 | 9 connections fail with `read ECONNRESET` |
| PGlite's built-in node-postgres adapter | Crashes: `TypeError: e.types?.forEach is not a function` (drizzle passes a type-parser object where an OID array is expected) |

Everything runs serially in one session. A read during another connection's open transaction waits for the commit (162 ms); no dirty reads, rollbacks correct. Any long transaction blocks the whole database, so no transaction may span an LLM call.

Existing app bug found: `drizzleClient` logs `{db: this.db}`, which throws `Converting circular structure to JSON`; the connection still works.

## 3. Job queue: pg-boss (`03-pgboss.mjs`)

pg-boss has a built-in PGlite adapter (`fromPglite`, `backend: 'pglite'`).

| Mode | Start | 5 jobs + 1 retry drained | Retried job |
|---|---|---|---|
| In process | 1.7 s (includes initdb) | 3.4 s | completed, retryCount 1, output saved |
| Socket | 163 ms | 3.4 s | completed, retryCount 1 |

`singletonKey` alone did not deduplicate; that needs a singleton queue policy. No hand-rolled jobs table is needed.

## 4. Reliability (`04-reliability.mjs`, `04b-fsync.mjs`)

Cold opens, 20 runs, a fresh child process each:

| | min | p50 | max |
|---|---|---|---|
| Open | 196 ms | 204 ms | 460 ms |
| First query | | 7 ms | |
| Close | | 11 ms | |
| Whole process | | 340 ms | 597 ms |
| RSS | | 285 MB | |

Hard kill, 10 rounds (SIGKILL of a writer child 0.5–3 s after it starts): 0 acknowledged commits lost in every round (up to 41,947 rows), checksums clean, no gaps, amcheck `bt_index_check` passes, reopen 129–305 ms.

**Two processes on one data directory:** the second process opened it with no error and both wrote for 3 s. Writer A was acknowledged up to 12,097 but max(n) after reopen was 11,034: about 1,063 acknowledged commits silently lost. The app must enforce a single owner.

**Durability:** PGlite starts Postgres with `-F`, so fsync is off (~7,100 commits/s). `ALTER SYSTEM SET fsync = on` is ignored. Dropping `-F` makes `fsync` report `on` (~4,000 commits/s), but Emscripten's NODEFS has no fsync operation, so nothing is flushed. Data survives a killed process, not power loss or an OS crash.

## 5. Vectors (`05-vectors.mjs`, `05b-vector-bench.mjs`, `05c-pgvector.mjs`)

110k × 384 vectors: 100k across 200 topics plus one 10k topic; median of 5 runs.

| Method | Topic (500) | Topic (10k) | All 110k |
|---|---|---|---|
| `real[]` rows → JS cosine | 58 ms | 1.4 s | 17.7 s (RSS ~5.5 GB) |
| `bytea` rows → JS cosine | 59 ms | 1.7 s | 18.2 s |
| Plain SQL over `real[]` (no extension) | 31 ms | 551 ms | 6.4 s |
| pgvector exact search, no index | 2.4 ms | 10.5 ms | 115 ms (RSS 261 MB) |

The bottleneck is copying rows out of PGlite (~0.15 ms per vector), not the scoring. Both formats take 184 MB per table. Inserting 110k rows one at a time took 139 s, so the app should batch inserts. Use pgvector in PGlite.

## 6. Memory, size, backup, portability

- Memory: ~250–290 MB RSS per process with PGlite open and idle.
- Package: 27 MB (wasm 9.1 MB + data 6.1 MB), no native modules.
- Data directory: 40 MB empty, 42 MB with the schema, 794 MB with the 110k vectors.
- Backup: `dumpDataDir('gzip')` took 22.8 s and produced a 650 MB tarball; `loadDataDir` restored it in 5.7 s with all rows intact. The WASM `pg_dump` in pglite-tools is untested.
- Node bug: on Node 22.22 for Windows, `fs.cpSync` with a non-ASCII source path silently exits with code 127; `fs.promises.cp` works. Supervisor and backup code must avoid `cpSync`.
- PGlite's PostgreSQL 19 dev base differs from a stock PG 16/17 development server.
- macOS/Linux: pure WASM and JS, so it should port unchanged; untested.

## Go conditions

1. Electron single-instance lock plus a lock file; PGlite opened only in the Local Service process.
2. `drizzle-orm/pglite` in process (one import change plus re-typing `Database`/`Transaction`); the socket server only for developer tools.
3. Periodic `dumpDataDir` backups as the power-loss mitigation.
4. The fixed desktop baseline schema.
5. pgvector for vector search.

## What would push us to native PostgreSQL

- Power-loss durability becomes mandatory and no fsync-capable filesystem layer appears.
- Real concurrency, long transactions that can't be restructured, or live external tools are needed.
- The PostgreSQL 19 divergence from the development server becomes a problem.
- Memory, WASM limits or backup size start to hurt.
- Single-owner locking proves unreliable in the field.

## Files

`01-migrate.mjs`, `01b-baseline.mjs`, `drizzle.baseline.config.ts`, `repos.ts`, `server.mjs`, `03-pgboss.mjs`, `04-reliability.mjs`, `04b-fsync.mjs`, `05-vectors.mjs`, `05b-vector-bench.mjs`, `05c-pgvector.mjs`, `06-maxconn.mjs`, `out/baseline/0000_desktop_baseline.sql`. `data/` is git-ignored; run `05-vectors.mjs` again before re-running `05b` or `05c`.
