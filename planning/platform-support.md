# Agreed v1 desktop support contract — Task #2

Initially approved on 2026-11-10; **hardware and resource targets revised by explicit user acceptance on 2026-11-14**. The [accepted resource amendment](resource-contract-2026-11-14.md) supersedes the original tight budgets and permits completing initial desktop integration with the existing pinned CPU model before later optimization. These are agreed engineering targets, not evidence of supported hardware or measured full-stack compliance. Further changes require benchmark evidence and explicit agreement.

The **2026-11-11** [scope amendment](v1-scope-2026-11-11.md) removes speech-to-text, retains PostgreSQL and defers pgvector. Text embeddings for PDF/YouTube reference retrieval remain required. The 2026-11-14 approval allows integration with the baseline model while smaller runtimes are evaluated later. The current [Windows v1 release scope](../docs/plan/windows-v1-release.md) records the subsequent platform and personal-app decisions.

## OS, architecture and distribution

| Platform | Release scope | Baseline | CPU | Installer |
| --- | --- | --- | --- | --- |
| Windows | v1 | Windows 10 22H2 legacy compatibility and Windows 11 primary | x86-64 | NSIS .exe |
| macOS | Later | macOS 13 Ventura or later | Intel x86-64 and Apple Silicon ARM64 | Signed and notarized .dmg for each architecture |
| Linux | Later | Ubuntu 22.04 LTS and Debian 12 minimum baselines | x86-64 | .deb with additional .AppImage where compatible |

32-bit systems are unsupported. Windows ARM64 and Linux ARM64 may be added only after native dependency validation; they are not current required v1 targets. Later recommended releases still require compatibility evidence; the wording above does not assert tests have run.

## Hardware

| Configuration | CPU | System RAM | Free disk | Display / storage |
| --- | --- | --- | --- | --- |
| Minimum | 64-bit, 4 physical cores | 8 GB | 10 GB free before installation | 1366 × 768; integrated graphics; SSD required |
| Recommended | 6–8 cores | 16 GB | 20 GB free | 1920 × 1080; SSD |

The retained embeddings run on CPU. Validate the 8 GB/four-core target with one active user and at most one ingestion/embedding job at a time, with bounded batches, caches, and background concurrency. Large libraries require separate capacity measurements.

## Performance and disk targets

| Production-build metric | Minimum-spec device | Recommended device |
| --- | --- | --- |
| Cold launch to interactive UI | ≤ 15 s | ≤ 15 s |
| Warm launch to interactive UI | ≤ 5 s | ≤ 3 s |
| Complete local backend/model ready | ≤ 30 s | ≤ 30 s |
| Normal combined application memory | ≤ 2 GB | ≤ 2 GB |
| Combined peak during one ingestion/embedding job | ≤ 3 GB | ≤ 3 GB |

Installer download target: **≤ 1.5 GB**. Installed application target: **≤ 3 GB**, including all bundled frontend/backend/database/cache runtimes, model and processing resources, attribution and verification metadata. Require **at least 10 GB free before installation**; 20 GB is recommended. Imported documents/media, growing databases and user backups require additional storage. Account for every shipped runtime/model/asset; no first-run runtime/model download or relabeling installed resources as user data. Installer/upgrade/restore preflight must calculate actual staging/data needs; initial free-space allowances are not unlimited upgrade or backup guarantees. GB/MB values use decimal bytes in evidence comparisons.

Use production builds and documented repeatable workloads on actual 8 GB/four-core SSD minimum configurations. Document OS/CPU/RAM/storage, dataset/media sizes, model revision, cache state, concurrency, network state and measurement method. Report all app-owned processes, including Electron, Next.js, Express, PostgreSQL and running embedding or conversion workers, and document shared-memory accounting. Measure interactive UI and full model readiness separately. Measure normal, background and one-job processing peaks against the 2 GB/3 GB combined targets. Measure CPU utilization and actual staging space to validate disk preflight.

## Local runtime and data lifecycle

Express, FastAPI, and primary data storage run locally. The installer supplies the runtimes, local database, and pinned model. The Windows desktop uses one automatic owner profile and retains applicable owner tools. Desktop v1 excludes sign-in, payments, classroom, outgoing email, speech-to-text, and backup or restore. Desktop study features are unlocked by default. Retained services such as YouTube and configured generation providers can use the internet. The website has its own deployment profile and retains its authentication, billing, classroom, and Redis-backed behavior.

PostgreSQL is retained by the user's 2026-11-11 decision; **pgvector is deferred from v1**. #4/#29 must prove relational migrations, PostgreSQL-specific SQL/JSONB, seeds, repository contracts and persistence without requiring the extension. Existing vector-dependent schema/queries need a reviewed compatibility path for retained PDF/YouTube reference retrieval; ordinary PostgreSQL storage plus application-side ranking is an unproven candidate. Preserve migration/data history and a future extension path. No database replacement is authorized.

Upgrades preserve data. Uninstall offers Keep and Delete for the app-owned database, uploads, caches, logs, and profile data. The local computer is the primary source of truth. Retained external services receive the data required for the user's requested feature. Desktop has no cloud database or synchronization.

## Evidence gates

For Windows v1, #22/#23/#25/#28/#33/#36 cover clean installation, startup/readiness, normal and peak memory, core functionality, bounded concurrency, restart and recovery, upgrades, and uninstall. #34 covers paths, ownership, and read-only installation. #38 covers native dependencies and #24/#26 cover signing and distribution. #21/#32 cover resources used by retained features. The macOS and Linux native tests stay in #46/#47 for later platform releases, and #35 tracks deferred backup and restore. The [historical acceptance review](resource-amendment-2026-11-14/acceptance-review.md) records evidence available at the time of the budget amendment.
