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
  I[Authenticated owner attaches a PDF to a topic] -->|owner and UUID| D
  D -->|internal path| F[Authenticated loopback call to FastAPI]
  F --> E[FastAPI validates path and embeds the PDF]
  T[Open a saved topic] --> M[Read the owner's latest input set]
  M -->|file ID| D
```

The supervisor supplies a credentialed PostgreSQL URL in `DOZU_DESKTOP_DATABASE_URL`. Express requires the literal host `127.0.0.1`, an explicit port and database name, and refuses URL options. Provision the base schema, including `public.users`, before launching Express. Reserve creation of `public.local_upload` for the desktop startup migration so its ledger and table are committed together.

```mermaid
flowchart LR
  S[Supervisor provisions base local database] --> C[Express validates desktop connection]
  C --> L[Acquire PostgreSQL transaction lock]
  L --> M{Upload migration recorded?}
  M -->|no| T[Create upload table and record migration]
  T --> A[Commit and bind loopback API]
  M -->|yes| A
  T -->|error| E[Roll back and leave API unbound]
```

Verify migration on first launch, repeat launch, and rollback when the base schema is missing. Metadata lookup should succeed after restart and deny a different owner.

The desktop download route is `GET /api/upload/:fileId/download`. It uses the same owner-and-ID lookup, checks the stored filename under the upload root, and delegates streaming and byte ranges to [Express download](https://expressjs.com/en/4x/api/response/#res.download). The response is an attachment with no shared caching. The preflight checks the path before Express opens it, so same-user path replacement remains a limitation.

Desktop Express skips public R2 upload, completion, and download routes. The shared R2 service also rejects internal desktop callers before creating a presigned URL, making a storage request, or recording an R2 completion.

Desktop file input set creation looks up the upload using the authenticated owner and saves the authoritative display metadata. Express resolves the path again for embedding and sends it only to FastAPI. The supervisor must pass both processes the shared uploads root and supply Express with `EMBEDDING_API_URL=http://127.0.0.1:<port>` and the same `DOZU_EMBEDDING_TOKEN` used by FastAPI. The private request disallows redirects and proxies. The direct public embedding entry point cannot provide an owner ID for this operation.

Desktop document metadata returns `fileId` and `mimeType` for the owner's latest saved file or media input set. Media also retains its transcript. The renderer can use the file ID with the authenticated download route and use the MIME type for its local preview. Website metadata continues to return the signed file URL.

Open work includes upload rollback and orphan cleanup, input-set recovery if embedding fails, deletion, migration policy for prior absolute-path records, local feedback, and the UI upload and readback flows. Verify streamed data, range handling, restart readback, owner isolation, and the paired FastAPI setup on Windows before enabling the UI.
