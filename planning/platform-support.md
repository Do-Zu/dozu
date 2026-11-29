# Agreed v1 desktop support contract — Task #2

Initially approved on 2026-11-10; **hardware and resource targets revised by explicit user acceptance on 2026-11-14**. The [accepted resource amendment](resource-contract-2026-11-14.md) supersedes the original tight budgets and permits completing initial desktop integration with the existing pinned CPU model before later optimization. These are agreed engineering targets, not evidence of supported hardware or measured full-stack compliance. Further changes require benchmark evidence and explicit agreement.

The **2026-11-11** [scope amendment](v1-scope-2026-11-11.md) removes speech-to-text, retains PostgreSQL and defers pgvector. Text embeddings for PDF/YouTube reference retrieval remain required. The 2026-11-14 approval makes smaller-runtime optimization follow-up work rather than a prerequisite to completing the initial baseline-model integration. [Outgoing email is excluded; Redis stays](v1-scope-2026-11-13-email.md), and [payment execution is excluded](v1-scope-2026-11-13-payments.md). On **2026-11-29**, the user confirmed **Windows x64 as desktop v1**, with macOS/Linux as later expansion, and deferred user-facing full-app backup/export/restore beyond v1. This dated amendment supersedes the earlier cross-platform v1 target; it does not change accepted resource limits.

## OS, architecture and distribution

| Platform | v1 scope | CPU | Installer target |
| --- | --- | --- | --- |
| Windows | **Required v1:** Windows 10 22H2 and Windows 11 | x86-64 | NSIS .exe primary; .msi optional for enterprise |
| macOS | Later expansion; baseline and acceptance are not set by v1 | Intel x86-64 and Apple Silicon ARM64 to validate | Signed and notarized .dmg per validated architecture |
| Linux | Later expansion; baseline and acceptance are not set by v1 | x86-64 to validate | .deb / .AppImage after native validation |

32-bit systems are unsupported. Windows ARM64 and Linux ARM64 may be considered only after native dependency validation. macOS/Linux support and installer baselines need their own planning and native evidence; they are not Windows v1 release gates. This support contract does not assert tests have run.

## Hardware

| Configuration | CPU | System RAM | Free disk | Display / storage |
| --- | --- | --- | --- | --- |
| Minimum | 64-bit, 4 physical cores | 8 GB | 10 GB free before installation | 1366 × 768; integrated graphics; SSD required |
| Recommended | 6–8 cores | 16 GB | 20 GB free | 1920 × 1080; SSD |

A dedicated GPU is not required; retained embeddings run on CPU. The 8 GB/four-core minimum is an accepted validation target and is not yet a verified support claim. Use one active local owner and at most one ingestion/embedding job at a time for minimum-device acceptance, with bounded batches/caches and controlled background concurrency. Concurrent LAN classroom hosting is excluded from desktop v1; the website remains unchanged. The earlier 4 GB/HDD minimum and 4 GB low-resource acceptance target are superseded. Preserve in-scope functionality while optimizing later.

## Performance and disk targets

| Production-build metric | Minimum-spec device | Recommended device |
| --- | --- | --- |
| Cold launch to interactive UI | ≤ 15 s | ≤ 15 s |
| Warm launch to interactive UI | ≤ 5 s | ≤ 3 s |
| Complete local backend/model ready | ≤ 30 s | ≤ 30 s |
| Normal combined application memory | ≤ 2 GB | ≤ 2 GB |
| Combined peak during one ingestion/embedding job | ≤ 3 GB | ≤ 3 GB |

Installer download target: **≤ 1.5 GB**. Installed application target: **≤ 3 GB**, including all bundled frontend/backend/database/cache runtimes, model and processing resources, attribution and verification metadata. Require **at least 10 GB free before installation**; 20 GB is recommended. Imported documents/media and growing local databases require additional storage. Account for every shipped runtime/model/asset; no first-run runtime/model download or relabeling installed resources as user data. Installer and upgrade preflight must calculate actual staging/data needs. User-facing full-app backup/restore is deferred beyond v1 under #35. GB/MB values use decimal bytes in evidence comparisons.

Use production builds and documented repeatable workloads on actual Windows 10/11 x64 8 GB/four-core SSD minimum configurations. Document OS/build/CPU/RAM/storage, dataset/media sizes, model revision, cache state, concurrency, network state and measurement method. Report all app-owned processes, including Electron, Next, Express, PostgreSQL and running embedding/conversion workers, with shared-memory accounting documented. Separate interactive-UI and complete backend/model readiness; an interactive shell is not proof the services/model are ready. Measure normal, background and one-job processing peaks against the 2 GB/3 GB combined targets. Warm-UI targets remain ≤5 s minimum/≤3 s recommended because the user did not revise them. No numerical CPU utilization cap or fixed peak upgrade-space budget was agreed; measure them and validate disk preflight.

## Local runtime and data lifecycle

Backend and primary data storage run locally. Internet is permitted for genuine third-party integrations retained in desktop, such as YouTube and configured AI services, where technically feasible. Desktop public sign-in, payment execution and classroom workflows are excluded; the existing website behavior is unchanged. Outgoing email and speech-to-text remain excluded by approved amendments. No externally hosted application backend is required for core local functionality. Bundle/provision required dependencies through installation; no manual Node, Python, database, Redis, Docker, WSL or developer tooling. Retain the self-contained pinned baseline model/runtime requirement.

PostgreSQL is retained by the user's 2026-11-11 decision; **pgvector is deferred from v1**. #4/#29 must prove relational migrations, PostgreSQL-specific SQL/JSONB, seeds, repository contracts and persistence without requiring the extension. Existing vector-dependent schema/queries need a reviewed compatibility path for retained PDF/YouTube reference retrieval; ordinary PostgreSQL storage plus application-side ranking is an unproven candidate. Preserve migration/data history and a future extension path. No database replacement is authorized.

Upgrades preserve data through a safe in-place migration path. User-facing full-app backup/export/restore is not required in v1 and remains future follow-up under #35. Uninstall retains the explicit keep-data/delete-all-app-owned-data choice, with reliable removal of app-owned databases, caches, logs and local data while protecting unrelated files. All managed data stays on the device unless the feature explicitly requires external communication. No cloud database/sync is introduced.

## Evidence gates

#38/#8/#23 and native #22/#45 must prove the Windows x64 runtime and revised resource budgets. #46/#47 are later macOS/Linux expansion evidence, not Windows v1 gates. #4/#45's historical proof metadata is not passing complete release evidence. #21/#32 include retained media/conversion/text-embedding/font/browser resources; exclude STT/pgvector-only resources, and require a retained non-STT consumer for FFmpeg. Electron + Next + Express + PostgreSQL + embedding/model and processing resources have not yet been shown to meet the complete revised budgets. The explicit 2026-11-14 approval changes the resource requirements; it does not change old measured results or pass implementation ACs.

#22/#23/#25/#28/#33/#36 validate clean Windows x64 installation, startup/readiness, normal/peak memory and core functionality, dependency compatibility, bounded concurrency, restart/recovery, data-safe upgrades/migrations and uninstall on the revised minimum configurations. Full-app backup/export/restore #35 is not a v1 gate. #34's final paths/ownership/read-only installation and #38's native dependency closure remain required. Signing/distribution remain #24/#26. Release compliance requires actual evidence; see the [AC review](resource-amendment-2026-11-14/acceptance-review.md).
