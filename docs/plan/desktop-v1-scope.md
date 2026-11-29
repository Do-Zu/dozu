# Desktop v1 scope and architecture boundary

**Status:** User-approved planning baseline, 2026-11-29. This records product scope; it does not claim implementation or release acceptance.

## Product boundary

- Deliver the first installable desktop app for **Windows 10 22H2 and Windows 11, x64**. macOS and Linux are later expansion targets with separate native packaging and evidence.
- Keep the existing website, hosted deployment, routes, billing and classroom behavior unchanged.
- Preserve the existing Next.js UI in desktop, including pages, layouts, navigation, locales and appropriate owner/admin tools. Exclude desktop public sign-in, payment execution and classroom workflows. Create one local owner automatically on first launch.
- Package and supervise the Electron shell, existing Next.js UI, local Express backend, local PostgreSQL database, local files/jobs, FastAPI embedding service, model and required native resources. Users should not install or configure runtimes or databases themselves.
- The desktop user's device is the source of truth. Do not require or introduce a centrally hosted Do-Zu backend, cloud database, or synchronization service. Optional internet access remains available for genuine third-party integrations where technically feasible.
- Use the same backend code and business rules for web and desktop through explicit runtime profiles. The website keeps its existing hosted database and providers; the desktop profile uses the local database and file provider. A browser UI served by the desktop, if retained, connects only to that desktop's localhost backend.
- **Do not include full-app backup, export or restore in v1.** Issue #35 remains future follow-up. Safe in-place application/database upgrades and an uninstall choice to keep or permanently delete app-owned data remain v1 requirements.
- Do not silently replace external integrations with simulations. Identify provider limitations involving public callbacks, shared secrets or remote state and design a secure user-owned/provider-supported path per integration.

## Suggested stack

| Concern | v1 direction |
| --- | --- |
| Desktop shell and installer | Electron + TypeScript; signed Windows x64 NSIS installer |
| UI | Existing Next.js App Router, with desktop and website build profiles |
| Backend | Existing Express service with explicit local-desktop and hosted-website profiles |
| Local data | Per-user PostgreSQL and app-owned local files; maintain PostgreSQL compatibility and the approved pgvector deferral |
| Embedding | Existing FastAPI/Python service and pinned CPU model, supervised locally |
| Monorepo/build | pnpm workspaces + Turborepo for JS/TS, locked `uv` tooling for Python |
| Process/data ownership | Electron supervisor, loopback-only service endpoints, OS-specific per-user data root, manifest-owned cleanup |

The installer owns runtime setup. Electron's renderer stays sandboxed with a narrow preload/IPC bridge; it receives the local API origin from the supervisor rather than assuming a fixed port. Store provider credentials in the OS credential store and never bundle publisher-owned secrets.

## Runtime flow

```mermaid
flowchart LR
  subgraph Desktop[Windows desktop installation]
    User[Desktop user]
    Electron[Electron shell and supervisor]
    NextD[Retained Next.js UI]
    ExpressD[Local Express desktop profile]
    PGD[Local PostgreSQL]
    Files[Owned local files and durable jobs]
    Embed[Local FastAPI and embedding model]
    Provider[Optional third-party APIs]
    User --> Electron
    Electron -->|starts and supervises| NextD
    Electron -->|starts and supervises| ExpressD
    Electron -->|starts and supervises| PGD
    Electron -->|starts and supervises| Embed
    NextD -->|discovered localhost API| ExpressD
    ExpressD --> PGD
    ExpressD --> Files
    ExpressD --> Embed
    ExpressD -->|only for a retained feature| Provider
  end
  subgraph Web[Existing website deployment, unchanged]
    NextW[Next.js website]
    ExpressW[Express website profile]
    DBW[Existing hosted database and providers]
    NextW --> ExpressW --> DBW
  end
  NextD -. shared UI/API source and contracts .- NextW
  ExpressD -. shared backend code and contracts .- ExpressW
```

## Delivery flow

```mermaid
flowchart TD
  Scope[Approved Windows v1 scope] --> Foundations[Monorepo and reproducible build]
  Foundations --> Local[Local data roots, DB, files, jobs and embedding]
  Local --> Profile[Desktop backend profile and retained UI routing]
  Profile --> Shell[Electron lifecycle and first-run local owner]
  Shell --> Package[Windows installer, upgrade and uninstall]
  Package --> Evidence[Native clean-machine and feature-parity evidence]
  Evidence --> Release[Windows x64 v1]
  Release -. later, separate native work .-> MacLinux[macOS and Linux expansion]
  Website[Existing website profile and deployment] -->|preserved and independently validated| Evidence
```

## Issue mapping and gates

- Product contract and roadmap: #1/#2; monorepo foundation: #5–#7/#10.
- Data ownership, persistence, queues and local services: #8/#18/#28–#30/#34/#38/#40.
- Retained frontend, local owner and desktop capability boundaries: #11–#17/#27/#31/#39–#44.
- Windows packaging, lifecycle and release evidence: #22/#23/#25/#26/#33/#36/#45. The accepted support/resource contract remains in [platform-support.md](../../planning/platform-support.md).
- #35 full-app backup/export/restore is future-only and is not a blocker or acceptance gate for Windows v1.
- #46 and #47 are future native macOS/Linux proofs, not Windows v1 gates.
- Desktop login, payment execution and classroom workflows are excluded; the website keeps those existing workflows. Do not infer that the corresponding website pages or behavior should be deleted.

## Open implementation decisions

1. For every retained third-party integration, verify callback direction, credential ownership, required internet access and behavior when the provider is unavailable. A provider requiring a public webhook cannot call a user's `localhost` directly.
2. Prove a versioned local database migration path and interrupted-upgrade recovery without making a user-facing backup feature a prerequisite. If preflight or the data-preserving recovery path is unverified, refuse the update before changing existing data.
3. Confirm browser-based access is loopback-only and cannot accidentally expose the local owner API to the LAN.
4. Validate license, native ABI, signing and installer size for every bundled database, Python, model and media/browser resource.

## Acceptance boundary

This scope is accepted when a Windows x64 v1 candidate can be installed on a clean supported machine, launch the local UI and backend without developer prerequisites or first-run runtime downloads, persist core user data locally across restart, use retained integrations only when required, safely upgrade through a verified transactional or restartable migration path, and offer uninstall Keep/Delete for app-owned data. If the path cannot be verified, block the update before modifying local data and report the reason. This migration-safety behavior is not a user-facing backup/export/restore feature. Feature-specific evidence and support/resource limits remain owned by the linked issues. No acceptance may be inferred from this document alone.
