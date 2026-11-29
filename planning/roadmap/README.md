# Active delivery reconciliation

> Historical reconciliation notes below are dated snapshots, not the current product contract. The 2026-11-29 approved Windows v1 scope is in [desktop-v1-scope.md](../../docs/plan/desktop-v1-scope.md); full-app backup/export/restore is deferred under #35, and desktop sign-in, payment execution and classroom workflows are excluded. macOS/Linux are later expansion targets. Use live GitHub issues and Project #6 as the delivery tracker.

**#7 foundation closure — 2026-11-13:** The user explicitly authorized separating the delivered JavaScript tooling foundation from later desktop proof. [The closure ledger](../toolchains/closure/README.md) records revised completed criteria, original unpassed criteria/owners, #48/#49 moved to this open roadmap, and #38 Ready as the next executable step. This supersedes the earlier #7-open checkpoint below; #1's product/release acceptance remains open.

**#7 follow-ups — 2026-11-13:** The user's completion review leaves #7 open/In Progress. [The gap ledger](../toolchains/follow-ups/README.md) links every unpassed criterion to an existing delivery issue or new #48/#49, which are open #7 subissues on Project #6. No full runtime/platform acceptance is inferred, and existing dependency/ownership fields are preserved.

**Latest foundation result — 2026-11-12:** #5 source import and #6 JavaScript workspace/build graph are completed after review. Both child issues and Project Status are Done; #1 remains In Progress. Source import and workspace evidence do not establish full-stack/installer/platform acceptance. See [workspace evidence](../workspace/README.md).

Read-back note: during this session, #4's five acceptance boxes and P1-P3 boxes were checked by an external edit. This task did not change its body and preserved that edit. Its live state remains closed/not_planned; the edit supplied no new passing evidence, so the completion ledger still contains only #2 and #3. See `verification.json` and the before/after snapshots.

Evidence availability: this checkout does not contain the newer `postgres-only/report.md`, `backend-local/report.md` or `desktop-preview/README.md` referenced by live comments/older links. The later 21-check Windows result is attributed to the live #4 closure comment, not independently reproduced here. Existing local proof files and original source commits were inspected; no missing artifact is claimed verified.

<!-- dozu-roadmap-checkpoint-2026-11-12:start -->
## Delivery reconciliation — 2026-11-12

#1 is actively coordinating delivery through child tasks. Only #2 requirements and #3 source audit are completed. All product acceptance criteria above remain open.

#4 was closed **not planned** at the user's Windows integration checkpoint; its unchecked checklist entry is historical, not a requirement to reopen or complete the canceled ticket. The latest [closure record](https://github.com/Do-Zu/dozu/issues/4#issuecomment-6825382086) reports 21 disposable-candidate Windows smoke checks, including real local first-owner setup/login/topic/Vietnamese-note persistence. It does not establish complete runtime parity. No full-stack installable ZIP was built and verified; the delivered welcome-page preview is narrower. The 983 MB original model/torch/Electron lower bound and 410.6 MB compression subset are component evidence, not installer measurements.

### Remaining proof obligations (replacement tracking)
Execute and attach fresh evidence through these existing delivery children, retaining #4 artifacts as historical inputs. This checklist replaces #4 as the roadmap's active proof ledger; no gate is waived by its closure.

- [ ] #8/#21/#29: retained 384-dimensional PDF/YouTube text ingestion, production repository/ranking, owner/topic isolation, persistence, migration safety, English/Vietnamese quality and realistic scale. PostgreSQL arrays/JSONB plus cosine remain a candidate.
- [ ] #11–#17/#39/#40: reviewed adoption of candidate fixes, full retained Next UI and website, real local bootstrap/seeds, shared browser/backend behavior and complete workflows; 84-page source inventory is not runtime parity.
- [ ] #7/#23/#32/#38: complete pinned runtime/model/browser/font/conversion resources, genuine installer and installed footprint; 250 MB/750 MB targets and all startup/memory targets remain unchanged.
- [ ] #22/#45/#46/#47: native Windows 10/11 x64, macOS 13+ Intel/ARM64, Ubuntu 22.04/Debian 12 x64 evidence on required configurations. Windows developer-host smoke checks do not pass this matrix.
- [ ] #25/#28/#31/#33–#37: lifecycle, clean-machine setup, process readiness/recovery, security/credentials, data-safe upgrades, and uninstall keep/delete evidence. Full-app backup/export/restore remains deferred beyond v1 under #35.
- [ ] #18–#21/#27/#30/#42–#44: local state/files/jobs/cache plus genuine external integrations and authoritative same-LAN classroom host. Payment execution stays deferred/blocked under #41; payment/history/admin pages stay inventoried.

The 2026-11-11 amendment remains authoritative: local speech-to-text and speech-only assets are excluded; media playback and genuine YouTube transcript text retrieval remain; PostgreSQL stays and pgvector is deferred. No required Dozu-hosted service/cloud synchronization or new scope reduction is introduced.

### Next executable child
#5 source import depends only on completed #3 and starts now; #6 workspace/build graph waits for #5 acceptance. First step: tracked-source provenance, exclusion ledger, bounded secret preflight and history/attribution/license review, preserving all three originals. No owner is invented; #1's existing assignment and #5's current assignment are preserved. Unsanitized source history must not be pushed. Existing #4 prerequisite links on #7/#12/#15/#34 and native proof tasks remain unresolved architecture gates pending a reviewed dependency transition; cancellation does not satisfy them or make them ready.
<!-- dozu-roadmap-checkpoint-2026-11-12:end -->

Historical snapshot preparation used `python planning/roadmap/reconcile.py`; do not use it to publish current criteria until its cached issue inputs and generated acceptance text are refreshed from the live tracker. Live issue/project snapshots are stored alongside this report. The original 44-item dashboard and the older 47-item board are distinct inventories.
