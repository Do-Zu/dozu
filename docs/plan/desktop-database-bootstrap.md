# Desktop database schema bootstrap (#29)

The schema generator uses the API’s Drizzle model exports. It excludes the website embeddings table and leaves the desktop uploads and embeddings tables to their existing migrations. The generated baseline preserves the shared relational schema so retained features can use their current repositories. Feature availability is set by the desktop runtime profile.

```mermaid
flowchart TD
  M[Review current Drizzle models] --> G[Generate desktop base SQL]
  G --> P[Package SQL beside the API output]
  S[Supervisor starts private PostgreSQL] --> R[Express opens a loopback connection]
  P --> R
  R --> T[Lock migration ledger and apply pending schema]
  T -->|commit| B[Bind Express to loopback]
  T -->|rollback| F[Report startup failure]
```

Run `pnpm --filter api-services db:generate:desktop-base` from the monorepo root to regenerate the candidate. Include `apps/api/desktop-schema/000-base.sql` next to the API distribution directory when assembling the desktop runtime. Freeze migration 000 for release and evolve the schema through new ledger entries.

Startup applies the baseline, upload, embedding, and [local owner](desktop-owner-bootstrap.md) migrations in one transaction. An existing schema without a baseline ledger entry needs explicit recovery or migration review. Existing tables cause strict DDL to fail and roll back.

The base SQL was applied transactionally to a fresh PostgreSQL 17.12 probe database with no pgvector. All 71 tables remained after shutdown and restart. The probe used disposable UTF-8 manifest builds on the Windows developer host. Verify the complete Express migration sequence, owner and settings, and rollback as part of the integrated Windows run. See the [Unicode PostgreSQL evidence](windows-postgresql-utf8.md).
