# Desktop upload records (#18)

The existing authenticated single-file upload in Express writes under the configured desktop uploads directory. In desktop mode it records an opaque UUID, an owner ID, a relative filename, and display metadata in PostgreSQL. The API returns the UUID as both `id` and `fileKey`. The metadata route queries by owner and UUID and returns the same response shape. The relative filename is internal.

```mermaid
flowchart LR
  U[Authenticated upload] --> S[Owned uploads directory]
  S --> V[Check saved file and relative filename]
  V --> D[(Local PostgreSQL upload record)]
  D --> R[Return opaque UUID and display metadata]
  Q[Authenticated metadata lookup] -->|owner and UUID| D
  G[Authenticated download or range request] -->|owner and UUID| D
  D --> P[Validate stored relative filename under uploads]
  P --> H[Stream as an attachment]
  W[Website upload and read] --> R2[Cloudflare R2 provider]
  X[Desktop code calls website provider] --> B[Reject before presigning or sending bytes]
```

Generate and apply the additive `local_upload` schema through the desktop database migration workflow before enabling the upload UI. Verify that metadata lookup succeeds after restart and denies a different owner.

The desktop download route is `GET /api/upload/:fileId/download`. It uses the same owner-and-ID lookup, checks the stored filename under the upload root, and delegates streaming and byte ranges to [Express download](https://expressjs.com/en/4x/api/response/#res.download). The response is an attachment with no shared caching. The preflight checks the path before Express opens it, so same-user path replacement remains a limitation.

Desktop Express skips public R2 upload, completion, and download routes. The shared R2 service also rejects internal desktop callers before creating a presigned URL, making a storage request, or recording an R2 completion. PDF embedding, input set lookup, and feedback still need their desktop storage paths wired before these workflows can pass acceptance.

Open work includes upload rollback and orphan cleanup after database or process failure, inline preview and deletion, migration policy for prior absolute-path records, and updating the UI, input sets, and PDF embedding to use the UUID. Verify streamed data, range handling, restart readback, and Windows path behavior before enabling the UI.
