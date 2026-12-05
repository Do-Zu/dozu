<!-- dozu-tracking:start -->
## Work tracking
Use the live **status:**, **priority:** and **complexity:** labels above; **Assignees** identifies the owner. These labels are separate from the task/ticket type.

**Planning complexity:** L - Native binary/model provenance, redistribution, dependency closure and architecture checks.
Complexity is a provisional scope/uncertainty estimate, not a delivery-time commitment. XL work must be split into executable subtasks before starting.
**Planning priority:** P0 - Architecture/foundation work that unblocks the implementation path.
<!-- dozu-tracking:end -->

## Outcome
Create reproducible release manifests for all bundled runtimes/extensions/resources and their redistribution obligations.

## Acceptance criteria
- [ ] Pin source/version/checksum/architecture for Electron/Node strategy, PostgreSQL/tools, Python/native libraries and embedding resources.
- [ ] Verify all required runtime dynamic libraries and native ABIs on clean target machines.
- [ ] Record licenses/attribution and permitted binary/model redistribution; obtain artifacts during controlled build/release assembly.
- [ ] Keep source credentials, developer caches and user data out of installers; supply component inventory and provenance.
- [ ] Define installed-resource verification and upgrade compatibility without requiring user-side package managers or runtime downloads.

## Architecture constraints
The complete existing Next.js UI and Express backend run locally with a local database/files. Desktop and local browser use the same localhost backend. Real third-party integrations may use the internet; preserve them wherever feasible. No central Dozu backend, cloud database, synchronization, shared publisher secrets in installers, or simulated replacements. All existing pages remain in scope; explicit v1 capability deferrals in the 2026-11-11 amendment below apply.

<!-- dozu-roadmap:SUPPLY-CHAIN -->

Phase: 1 Foundation | Priority: P0

Parent roadmap: https://github.com/Do-Zu/dozu/issues/1

## Dependencies
- #7 - [Task] Pin portable toolchains and runtime-compatible builds

<!-- dozu-v1-scope-2026-11-11:start -->
## User-approved v1 scope amendment — 2026-11-11

- Remove local speech-to-text from this version: no whisper.cpp server, tiny speech model, speech startup/readiness gate or speech-only assets. Retain independent media playback and genuine existing YouTube transcript text retrieval. Preserve source/page inventory; no fake transcript or new cloud STT fallback.
- Keep PostgreSQL; **defer pgvector**. A private relational cluster, reviewed migrations/seeds, persistence and data-safe upgrades remain required. Current vector(384), `<=>` and HNSW consumers need explicit reviewed adaptation; do not blindly run vector-dependent migrations, discard data or replace PostgreSQL.
- The measured 479.729 MB MiniLM snapshot is a separate **text-embedding model**, used by retained PDF/YouTube reference search and ingestion. The user's condition for dropping its experiment is not met: keep smaller-runtime/quantization proof scoped to these consumers. No working smaller runtime or pgvector-free ranking implementation is claimed.
- Ordinary PostgreSQL array/JSONB vector storage plus bounded application-side cosine ranking is an evaluation candidate only. Prove owner/topic filtering, 384-value shape, ranking/topK/ties, persistence/migration, quality and realistic scale/resource budgets before adopting it. Semantic reference retrieval has not been deferred by this decision.
- Exclude FFmpeg only when its sole consumer is deferred speech-to-text; separately prove any retained non-STT need. Keep required document/URL/PDF/editor/media/font/browser resources. OS/CPU/installers, 250 MB installer/750 MB installed and memory/startup targets remain unchanged. Payments remain deferred under #41; classrooms remain LAN.

Source trace: `PdfFileEmbeddingStrategy.ts`, `YoutubeEmbeddingStrategy.ts`, `BaseEmbeddingStrategy.queryTopSimilarity()`, `inputSet.service.ts`, UI topic `components/reference/Reference.tsx`, and separate `features/whisper/api/whisper.service.ts`. Full record: local `planning/v1-scope-2026-11-11.md`. Earlier audits/measurements are historical evidence. Planning updates are not implemented feature removal or passing acceptance.
<!-- dozu-v1-scope-2026-11-11:end -->

<!-- dozu-toolchain-foundation-ready-2026-11-13 -->
## Next executable desktop step after #7
The user authorized completing #7 as the committed, measured JavaScript tooling foundation. Its original broader release proof is transferred to its independent roadmap owners; this issue's #7 foundation prerequisite is now satisfied. Mark this issue Ready/Todo, not Done. #48/#49 remain open under #1 and no #7-to-#38 reverse dependency is introduced.

Start by inventorying and pinning candidate per-target artifacts, strategy, checksums, licenses and required native libraries. Include the retained Redis runtime where required; do not implement the older #30 removal proposal. No SMTP/PayOS/STT-only resources are required. Preserve PostgreSQL without pgvector, required PDF/YouTube text embeddings, all other website/UI features and LAN scope. Final shipped versions must pass #48's security review; candidate manifests do not certify complete native compatibility. #8/#29/#32/#23 and native #22/#46/#47 still own their integration/release gates.

Existing state/evidence: dev 8e7b7d134ec450ecd0244ab8deaee3d67b9379bb; Node build baseline 22.22.0/module ABI 127/Node-API 10; Windows SWC load only; no selected production Electron/Node/Python/PostgreSQL manifest yet. The API probe's ten-second bound against unavailable DB/Redis is not readiness evidence. No existing criterion on this issue is checked by #7 closure.
