# Monorepo and build foundation plan (#5, #6, #7, #9, #10)

Status: #5, #6, and the narrowed #7 JavaScript tooling foundation are recorded complete. This document records the durable workflow and remaining boundaries; it does not claim desktop packaging or local-service acceptance.

## Prerequisites

- Source provenance and the website deployment baseline from #3.
- Preserve the existing Next.js website, Express website profile, and FastAPI website deployment.
- JavaScript workspace/build changes remain pinned to the completed #6/#7 decisions; Python tools use the repository's locked `uv` environment.

## Build flow

```mermaid
flowchart LR
  UI[Existing Next.js source] --> WEB[apps/web workspace]
  API[Existing Express source] --> SVC[apps/api workspace]
  EMB[Existing FastAPI source] --> PY[services/embedding]
  UI --> LOCK[pnpm workspace lock and task graph]
  API --> LOCK
  EMB --> UV[Locked uv environment]
  LOCK --> DEV[Local development and CI]
  UV --> DEV
  DEV --> SITE[Retained website build and deployment]
  DEV --> DESKTOP[Desktop-ready app/service artifacts]
  SITE -->|website profile and existing providers| HOST[Current website infrastructure]
  DESKTOP -->|later steps package local runtimes| PC[User computer]
```

## Implementation sequence

1. Keep source ownership clear: Next.js UI in `apps/web`, Express in `apps/api`, and Python embedding service in `services/embedding`.
2. Preserve one lockfile/toolchain policy per ecosystem; use workspace scripts to call app-level commands without hiding their outputs or prerequisites.
3. Define task-graph inputs/outputs and cache boundaries so generated desktop artifacts cannot be mistaken for the website deployment package.
4. Keep website CI/deployment explicit and independent from Windows desktop packaging. Desktop artifacts are produced only from reviewed, pinned resource inputs.
5. Make diagnostics report missing native tools/resources before package assembly; the end-user installer must not require Node, Python, PostgreSQL, Docker, or WSL installed separately.

## Acceptance evidence

- Frozen workspace install and dependency graph are reproducible from a clean checkout.
- Root and app-level development/build/package entry points report their selected profile and output location.
- Existing website build/package/deployment path continues to produce the same website runtime profile and provider behavior.
- Desktop resource staging is separate, provenance-recorded, and does not contain developer secrets, caches, or user state.

## Unresolved decisions

- Native Windows runtime closure and resource provenance remain with #38 and the packaging/supervisor plans.
- The selected desktop queue backend is PostgreSQL-backed BullMQ; the website retains Redis. Keep this runtime separation explicit in workspace scripts and deployment packaging.
- macOS and Linux build targets are future platform work after native Windows v1 evidence.
