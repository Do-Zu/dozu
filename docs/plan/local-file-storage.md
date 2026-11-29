# Desktop local file storage boundary (#18)

Status: design plan based on the current API and web source inventory. Local storage adapters, authenticated streaming routes, and data migration are not implemented by this plan.

## Goal

Keep application-owned uploads, generated files, and their metadata on the desktop user's machine. Preserve the hosted website's current Cloudflare R2 flow. Both runtime profiles should use the same API contracts and business rules while selecting a different storage provider.

## Prerequisites

- #34 must define the owned root, uploads/generated subpaths, temporary staging, and cleanup boundaries. Full-app backup/restore is deferred beyond v1.
- #29 must provide the local PostgreSQL profile for durable file metadata; do not treat process-memory maps as persistent storage.
- #40 must select desktop versus website storage explicitly and fail closed when the desktop filesystem provider is unavailable.
- #8 must define the authenticated local FastAPI PDF handoff so embedding can read authorized bytes without R2 URLs or renderer-visible paths.
- Keep the existing R2 provider contract for the website and map legacy `fileKey` metadata without interpreting keys as local paths.

## Storage flow

```mermaid
flowchart LR
  subgraph Web[Existing website profile]
    W[Next.js web client] -->|presigned upload| APIW[Express website API]
    APIW --> RW[R2 provider adapter]
    RW --> R2[Cloudflare R2]
  end
  subgraph Desktop[Desktop profile]
    D[Next.js UI in Electron] -->|authenticated localhost request| APID[Express local API]
    APID --> AUTH[User and role authorization]
    AUTH --> META[Local PostgreSQL file metadata]
    AUTH --> FS[Desktop filesystem adapter]
    FS --> FILES[Manifest-owned uploads and generated files]
    APID -->|narrow supervised loopback handoff| EMB[Local FastAPI embedding service]
    EMB -->|request bytes by opaque file ID| APID
  end
  APID -->|only explicit internet-dependent features| EXT[Third-party APIs]
```

Desktop uploads must not silently fall back to R2. The UI never receives an absolute filesystem path. The website keeps its current provider behavior through the R2 adapter.

## Current R2 coupling

The current `uploadFileServiceOnR2` is called directly from:

- `apps/api/src/controllers/uploads/upload.file.controller.ts` for presigning, retrieval, download, and upload completion.
- `apps/api/src/services/inputSet/inputSet.service.ts` to resolve files referenced by input sets.
- `apps/api/src/services/embedding/v1/strategies/PdfFileEmbeddingStrategy.ts` to retrieve PDF content for embedding.
- `apps/api/src/controllers/feedback/feedback.controller.ts` for explicitly submitted feedback images.

Assignment and learning-material attachment responses build `/api/upload/r2/:fileKey` URLs. The web client at `apps/web/src/services/upload/upload.service.ts` currently performs an R2 presigned upload. Moving only the upload controller would leave reads and embedding cloud-dependent.

The separate single-file upload route also persists `file.path` directly in input-set metadata. That becomes an absolute machine-specific path in desktop mode, not a portable file reference. Replace it with the same opaque provider-neutral file ID used by the local adapter, while keeping legacy website metadata compatible during migration.

## Recommended provider boundary

Introduce a provider-neutral application file store with operations for staged upload, finalize, metadata lookup, authorized stream/read, range stream, and delete. Keep the existing R2 service as the website adapter. Add a desktop filesystem adapter that stores bytes under the manifest-owned data root and stores opaque file references plus owner, MIME type, byte size, checksum, and timestamps in PostgreSQL.

Keep existing response shapes where practical so web UI consumers do not need a second upload implementation. Desktop references must be opaque IDs; never return an absolute filesystem path or accept a caller-supplied path. Resolve an ID through authorized metadata before accessing a file.

Desktop upload, preview, download, and media routes must authenticate the application user, enforce owner/role access, validate content type and size, and stream from the local store. Media routes should support HTTP range requests. Stage writes under an app-owned temporary directory and move into the final store only after size/checksum validation. Define a recovery/consistency policy for database metadata and byte changes.

The desktop selects the local adapter through an explicit runtime profile and fails closed if local storage is unavailable. Third-party ingestion such as YouTube remains a separate network feature and should continue to work when internet access is available.

## FastAPI embedding handoff

The API currently creates a signed R2 download URL before PDF embedding. For desktop, replace that provider-specific dependency with a narrow local handoff: either stream bytes from Express to FastAPI over the supervised loopback connection, or provide a short-lived, single-purpose localhost download URL protected by the local service credential. Do not expose filesystem paths or put a reusable desktop secret in the renderer. Choose the transport after checking payload sizes, retry behavior, and the FastAPI service's request contract.

## Implementation steps

1. Inventory every R2 read/write/delete call and define the provider interface and common file-reference contract.
2. Implement the website R2 adapter without changing observable behavior.
3. Implement the desktop filesystem adapter under the data-ownership manifest, with PostgreSQL metadata and authenticated localhost streaming/range routes.
4. Move upload, attachment, input-set, feedback, and PDF embedding consumers behind the adapter. Replace the single-file route's raw `file.path` metadata with an opaque file ID. Keep explicit feedback submission distinguishable from private application storage and make its network behavior visible to the user.
5. Add a versioned migration/compatibility policy for existing R2 `fileKey` metadata; never interpret an R2 key as a local path.
6. Prove upload/read/range/delete/restart behavior on desktop and verify website R2 behavior remains intact. Full-app backup/restore is not a v1 gate.

## Security and acceptance gates

- No arbitrary path input; paths are derived only from validated internal IDs and the owned storage root.
- Every operation checks the authenticated user's existing authorization before resolving metadata.
- Review localhost binding, origin/CSRF handling, and local-service credentials with the desktop API boundary; loopback alone is not authentication.
- File metadata and bytes remain consistent across restart. Full-app backup/restore is deferred beyond v1.
- Website and desktop profiles select their intended provider explicitly and fail closed if misconfigured.

The live #18 issue remains the acceptance source of truth. This plan does not pass its criteria.
