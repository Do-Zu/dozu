# Local services, files, and packaged resources plan (#8, #18, #27, #32, #40)

Status: design plan. The API/FastAPI path work in the current worktree is partial and unverified. #40's local owner decision is recorded; the database/job foundations and resource package still need implementation evidence.

## Prerequisites

- #34 data-root and ownership contract; #29 local database and migrations. The #30 PostgreSQL-backed BullMQ choice is settled; its provider implementation gates queue-consumer migration, not the unrelated file/resource work here.
- #27 provider integration boundary before changing OAuth callbacks, user-owned credentials, or external provider behavior.
- #38 reviewed native runtime/model inventory before adding binaries to a release package.

## Runtime flow

```mermaid
flowchart LR
  UI[Existing Next.js UI] -->|localhost only| API[Local Express API]
  API --> OWNER[Auto-created local owner]
  API --> DB[Per-user local PostgreSQL]
  API --> FILES[Manifest-owned local files]
  API --> EMBED[Local FastAPI embedding service]
  EMBED --> MODEL[Installed pinned model and tokenizer]
  EMBED --> FILES
  API -->|user-authorized feature call| EXT[Real external provider APIs]
  EXT -. never owns canonical app data .-> DB
  WEB[Existing website profile] --> WAPI[Website Express profile]
  WAPI --> WDB[Existing website DB and R2/provider adapters]
  WAPI --> WREDIS[Existing website Redis]
```

## Implementation sequence

1. Keep desktop and website as explicit runtime profiles. Desktop selects local PostgreSQL/files and user-scoped provider credentials; website retains its current database, Redis/provider adapters, and R2 behavior.
2. Implement #40 bootstrap so the first desktop launch creates one local owner and starts with built-in local features unlocked. Do not show desktop account sign-in or subscription purchase.
3. Implement #18's storage provider boundary. Persist stable relative file references in PostgreSQL, resolve them under the manifest-owned root, and keep user-selected external paths outside app cleanup ownership.
4. Package #8's pinned CPU embedding runtime/model and #32's traced frontend/PDF/conversion assets. Startup must use installed files, report missing/corrupt resources, and never require first-run Python, pip, model downloads, or CDN fallback for bundled assets.
5. Apply #27's provider-specific desktop constraints: external requests are allowed for genuine features, but secrets are user-owned, stored through OS credential facilities, and never embedded in the installer or exposed to the renderer.
6. Keep all generated/uploaded files and embedding temporary/model caches inside the approved data/resource roots. Preserve the API's desktop-only local URL/token checks.

## Acceptance evidence

- Desktop writes survive restart and resolve through provider-neutral local references; website storage continues to use its existing provider.
- A clean desktop install loads the Next.js UI and the pinned embedding model without developer tools or model/runtime downloads.
- PDF and existing YouTube-transcript embedding preserves the 384-dimensional contract and rejects paths/URLs outside the configured local boundary.
- Real configured external provider calls remain genuine, use scoped credentials, and leave the local database/files as the primary source of truth.
- Asset/runtime inventories include hashes, licenses, target ABI, and exact installed paths.

## Remaining decisions and implementation gates

- #30's desktop queue choice is recorded. Migrate durable state deliberately and keep website Redis unchanged.
- #27 must decide per-provider callback and credential models. Do not ship publisher-owned OAuth, SMTP, AI, or merchant secrets.
- The user's desktop exclusions (sign-in, payments, classrooms) override older generic parity notes; the website remains unchanged.
