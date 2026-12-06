# PGlite is the local database

The Local Service stores everything in PGlite, PostgreSQL compiled to WebAssembly and loaded as an npm package, opened in-process through `drizzle-orm/pglite`. It keeps the existing PostgreSQL schema, Drizzle repositories and SQL, needs no database binaries or second process, and passed every launch and crash test in a Unicode profile path (20/20 cold opens at ~0.2 s, no committed write lost across 10 hard kills). pg-boss runs on it as the job queue that replaces Redis, and pgvector is available as a PGlite extension. Prototype and numbers: `planning/desktop/prototypes/pglite/FINDINGS.md`.

## Considered Options

- Portable native PostgreSQL: durable against power loss and fully concurrent, but brings back binary acquisition, a second process and the Unicode-path failures seen earlier.
- SQLite: rejected; the schema relies on enums, jsonb, arrays and 88 raw SQL queries.

## Consequences

- Only one process may open the data directory: PGlite has no locking, and two writers silently lost ~1,000 acknowledged commits. The Desktop App enforces a single instance and a lock file, and only the Local Service opens the database.
- PGlite never fsyncs, so data survives a killed process but not power loss or an OS crash. The Desktop App takes periodic backups (`dumpDataDir`) as mitigation.
- The database is single-connection: no transaction may span an LLM call or other long work.
- Revisit native PostgreSQL if power-loss durability becomes mandatory, real concurrency is needed, or single-owner locking proves unreliable.
