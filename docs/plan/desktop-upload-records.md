# Desktop upload records (#18)

The existing authenticated single-file upload in Express writes under the configured desktop uploads directory. In desktop mode it records an opaque UUID, an owner ID, a relative filename, and display metadata in PostgreSQL. The API returns the UUID as both `id` and `fileKey`. The metadata route queries by owner and UUID and returns the same response shape. The relative filename is internal.

```mermaid
flowchart LR
  U[Authenticated upload] --> S[Owned uploads directory]
  S --> V[Check saved file and relative filename]
  V --> D[(Local PostgreSQL upload record)]
  D --> R[Return opaque UUID and display metadata]
  Q[Authenticated metadata lookup] -->|owner and UUID| D
```

Generate and apply the additive `local_upload` schema through the desktop database migration workflow before enabling the upload UI. Verify that metadata lookup succeeds after restart and denies a different owner.

Open work includes upload rollback and orphan cleanup after database or process failure, file streaming and deletion, migration policy for prior absolute-path records, and updating the UI, input sets, and PDF embedding to use the UUID. Storage failures and native path behavior still need runtime verification.
