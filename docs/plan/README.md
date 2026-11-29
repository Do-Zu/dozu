# Do-Zu monorepo and desktop delivery plan

This is the implementation-plan index. Each building step gets its own Markdown plan in this folder, with a flow diagram, prerequisites, implementation sequence, and acceptance evidence. GitHub Issues remain the delivery tracker; a written plan does not mark an issue complete.

## Product and architecture

- Keep the existing website and its deployment available.
- Package the existing Next.js interface as a Windows-first desktop application. Preserve included pages, navigation, locales, and owner/admin tools; desktop excludes public sign-in, payments, and classroom flows.
- On first launch, create one local owner and unlock built-in local features. Retain a local profile/settings UI and applicable owner/admin tools. The website keeps every current route and behavior. See the [product and data boundary in the project Wiki](https://github.com/Do-Zu/dozu/wiki/Desktop-Architecture-and-Roadmap#product-and-data-boundary).
- Reuse the existing Express and FastAPI code. Desktop runs local service processes; the website keeps its hosted runtime profile. Share source and API contracts, not one remote service instance.
- Store desktop accounts, progress, settings, jobs, and application-owned files locally. No central Do-Zu backend, cloud database, or synchronization service is required.
- Allow internet access for retained features that need real third-party services, such as YouTube retrieval, configured AI APIs, and email delivery where an included workflow uses it. Desktop account sign-in, payment, and classroom flows are excluded; the website is unchanged. Store user-owned provider credentials securely and do not ship shared publisher secrets.
- First native target: Windows x64. Treat macOS and Linux as later expansion targets that need their own native packaging and acceptance.
- The current approved product boundary and implementation dependencies are recorded in [desktop v1 scope and architecture](desktop-v1-scope.md). Full-app backup/export/restore is future-only; in-place upgrade safety and uninstall Keep/Delete remain required.

## Recommended stack

| Layer         | Recommendation                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------ |
| Monorepo      | pnpm workspaces + Turborepo for JavaScript/TypeScript; locked `uv` environment for Python                          |
| Desktop shell | Electron + TypeScript, sandboxed renderer, narrow preload/IPC bridge                                               |
| UI            | Existing Next.js App Router, standalone output for desktop plus existing website build                             |
| API           | Existing Express/TypeScript service with explicit website and desktop profiles                                     |
| Embeddings    | Existing FastAPI/Python service with pinned local CPU model/runtime                                                |
| Database      | Per-user bundled PostgreSQL, loopback-only; preserve existing PostgreSQL semantics                                 |
| Files         | Local manifest-owned filesystem plus PostgreSQL metadata for desktop; existing R2 adapter retained for the website |
| Installer     | Signed Windows x64 installer bundling the shell, runtimes, service code, database, model, and required resources   |

Electron supervises packaged local processes and provides the installed Chromium runtime while retaining the Next.js UI. The renderer has no Node.js access. Use OS credential storage for user-owned provider credentials. Do not depend on users installing Node.js, Python, PostgreSQL, Docker, or WSL.

## Runtime flow

```mermaid
flowchart LR
  subgraph Desktop[Windows desktop installation]
    E[Electron supervisor]
    U[Existing Next.js UI]
    A[Local Express API]
    P[Local PostgreSQL]
    F[Owned local files]
    M[Local FastAPI embedding service]
    X[Optional third-party APIs]
    E -->|launch and supervise| U
    E -->|launch with desktop profile| A
    E -->|launch and monitor| P
    E -->|launch and monitor| M
    U -->|localhost API| A
    A --> P
    A --> F
    A --> M
    A -->|only when a feature needs internet| X
  end
  subgraph Website[Existing website deployment]
    W[Existing Next.js website]
    H[Express website profile]
    R[Existing website database and R2 storage]
    WR[Existing website Redis]
    W --> H
    H --> R
    H --> WR
  end
```

The desktop and website share backend source and contracts. Their runtime profiles, databases, and file providers stay separate. A local browser, if supported, talks to the same running desktop API through localhost.

## Delivery sequence

The sequence is constrained by the approved scope in [desktop-v1-scope.md](desktop-v1-scope.md); issue descriptions/acceptance are the live delivery contract. The historical backlog snapshot may not reflect every live amendment.

| Step                                                                     | Issues                                      | Plan                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------ | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Monorepo/build foundation; retain the website build                   | #5, #6, #7                                  | [Monorepo build foundation](monorepo-build-foundation.md); the [older monorepo/desktop proposal](../../planning/monorepo-desktop-plan.md) is retained as historical context and is superseded by this current plan and live issue acceptance; tracker marks #5/#6/#7 done |
| 2. Data ownership contract, local roots, permissions, and cleanup | #34, #38, #12, #29, #28, #23, #36, #22 | [Windows data ownership](windows-data-ownership.md); [ownership ticket sequence](data-ownership-ticket-sequence.md); native package gates remain open |
| 3. Local persistence and durable job state                               | #29, #30                                    | [Local database and durable jobs](local-database-and-durable-jobs.md); PostgreSQL is the desktop relational store and selected durable queue backend; website Redis remains unchanged                                                                                        |
| 4. Desktop backend profile, files, and embedding resources               | #18, #27, #40, #8, #32                      | [Local services and resources](local-services-and-resources.md), [local owner](local-owner-profile.md), and [local files](local-file-storage.md); preserve the website's existing R2/provider behavior and require user-owned credentials for retained external integrations |
| 5. Frontend runtime-discovered local API origin                          | #11                                         | [Frontend local API origin](frontend-local-api-origin.md); must complete before desktop routing can safely use dynamically assigned localhost endpoints                                                                                                                      |
| 6. Electron host adapters around the retained UI                         | #12, #15                                    | [Desktop host adapters](desktop-host-adapters.md); blocked by #11 and #34                                                                                                                                                                                                    |
| 7. Runtime assembly, local service supervision, and first-run lifecycle  | #28, #33, #38                               | [Windows runtime assembly](windows-runtime-assembly.md), [desktop runtime supervision](desktop-runtime-supervision.md); #11/#40 provide the local UI/API integration gates before full packaging; #28 depends on #29, #40, #8, and #12; package only reviewed runtime artifacts |
| 8. Provider-specific capability and integration decisions                | #27, #41, #42, #43                          | [Desktop capability boundaries](desktop-capability-boundaries.md); desktop excludes sign-in/payment/classroom flows while retaining website behavior and genuine configured providers                                                                                        |
| 9. Signed installer, data-safe upgrades, and retained-feature acceptance | #16, #21, #22, #23, #24, #25, #26, #36, #45 | [Release parity and lifecycle](release-parity-and-lifecycle.md); define clean-machine evidence per release target; full-app backup/restore is deferred beyond v1 and #4's checkpoint does not certify the full stack                                                         |

## Current work

The 2026-11-29 frontend persistence audit found user-owned `localStorage` state (auth/profile, local quizzes, memory-match progress, gamification activity, and Pomodoro settings) plus IndexedDB audio Blobs. The ownership manifest lists 16 evidence files under `browser/session`; the local #12 draft maps Electron `sessionData` to `%LOCALAPPDATA%/Do-Zu/Dozu/browser/session` and leaves website browser storage unchanged. Actual Electron path rooting, storage-size reporting, desktop auth-token behavior, packaged path/ACL proof, and Keep/Delete integration remain unverified.

The Express path-guard implementation is pushed on [branch `codex/issue-34-express-path-guards`](https://github.com/Do-Zu/dozu/tree/codex/issue-34-express-path-guards) at [commit `deac202`](https://github.com/Do-Zu/dozu/commit/deac202), with [draft PR #60](https://github.com/Do-Zu/dozu/pull/60) open and mergeable. The FastAPI shared-upload-root change remains in [draft PR #59](https://github.com/Do-Zu/dozu/pull/59). This documentation branch publishes the Windows ownership contract and cleanup manifest without claiming that packaged acceptance is complete. The Express path guard performs a lazy Koffi/Win32 `FILE_ATTRIBUTE_REPARSE_POINT` query on each existing component. A sanitized standalone-Node probe loaded the pinned Koffi package and called `GetDriveTypeW` on the developer host; [#38 runtime evidence](https://github.com/Do-Zu/dozu/issues/38) records that probe. A second direct native-call probe ran `assertNotWindowsReparsePoint` on Windows with Node v22.22.0: a normal directory passed and a missing path was rejected at `CreateFileW` (Win32 error 2). [#34 Windows path evidence](https://github.com/Do-Zu/dozu/issues/34) records the exact scope and gaps. Junction creation was denied by the current environment, so real reparse-point rejection and native metadata-query failure handling, packaged Electron behavior, and installer/clean-machine behavior remain unverified. Stubbed Koffi responses exercised the actual helper branches for a synthetic reparse attribute and metadata-query error, confirming fail-closed behavior and handle closure; these checks do not validate the real Windows API. FastAPI root validation checks existing ancestors for links/reparse points, rejects non-fixed Windows data volumes before temp/cache creation, and the PDF reader rechecks every local path component before opening. The FastAPI launcher and config now reject raw `..` components in configured data/file roots before `abspath` normalization. A static sweep of API and embedding filesystem call sites found no uncovered retained data sink, but these preflight checks still leave a same-user replacement race. Windows ACL enforcement, Electron Local AppData resolution, packaged path/file-boundary proof, storage UI, data-safe upgrades, and uninstall deletion remain open. Full-app backup/restore is deferred beyond v1. The local-file storage plan is design work for #18 and does not claim an adapter exists yet.

The 2026-11-28 static source sweep covered direct Node filesystem operations under `apps/api/src` and Python `pathlib` reads/writes under `services/embedding`; it found no uncovered retained API/embedding data sink. The identified mindmap, text/PDF/stream, upload, conversion, and avatar file sinks repeat desktop path checks at use; URL-to-PDF conversion rechecks its output after page navigation immediately before Puppeteer writes; conversion deletion and avatar cleanup reject raw `..` segments before path resolution, and disk-backed upload destinations revalidate the owned directory before each upload, as recorded in the [#34 plan](windows-data-ownership.md). Desktop mode rejects parent-directory components before normalization; Express and FastAPI also reject Windows device aliases, alternate data streams, reserved filename characters, and trailing periods/spaces. The ownership manifest specifies that desktop embedding will use a supervisor-selected, manifest-listed read-only model while preserving the website's configured model path. The API typecheck passed after these changes. The legacy local Whisper writer has no API call site. Desktop data roots reject Windows device namespaces, UNC shares, and mapped network drives, and fail closed for unknown or non-fixed volumes. Cross-process packaged path behavior, Windows ACLs, OS-user isolation, and same-user race resistance remain unverified.

## Tracker publication status

On 2026-11-29, GitHub updates were completed through the signed-in browser. Issues #14, #17, #22, #25, #41, and #43 now reflect the confirmed personal desktop scope. #14 specifies an auto-created local owner without desktop sign-in; #17 defines the preserved website and desktop route matrix; #22 targets Windows x64 v1 with macOS/Linux later; #41 excludes desktop payment flows while preserving website billing; #43 excludes desktop classroom flows while preserving website behavior; and #25 remains the data-safe in-place upgrade task without user-facing backup/restore or a #35 dependency. #25 is labeled `status:blocked`, `priority:P1`, `complexity:L`, and `task`; Project #6 shows it in Block with #23 and #24 named as blockers. These scope amendments and dependency gates do not count as implementation or release acceptance.

The saved Project #6 table view exposes Priority, Complexity, Labels, and Blocker. The #35 project Priority is P3 to match its `priority:P3` label; it remains future follow-up, not a v1 gate. #14 is Block/P1/M with #34/#40/#11/#12 dependencies; #17 is Ready/P1/XL and depends on #2/#3; #22 is Block/P1/XL pending the Windows release and local-data prerequisites; #34 remains In Progress/P0/M. Its Blocker field now says #34 still owns the contract, manifest, and service-side path guards, while packaged Windows path/reparse, ACL, and race proof are assigned to #22/#23; #41 is Block/P1/M with #17/#40 dependencies; and #43 is Block/P1/M with #12/#17 dependencies. The Depends on project fields for #14, #41, and #43 now match their issue descriptions. Issue descriptions for #34/#12/#28/#36 were refreshed on 2026-11-29; their status, priority, and complexity fields were left intact. This is not a full issue-by-issue consistency audit.

The six #30 queue tasks have been published as #51–#56, added to Project #6, and linked from the parent issue. Full-app backup/restore remains outside v1; safe in-place database upgrades and uninstall Keep/Delete remain required. Live #14, #17, #22, #25, #30, #35, #41, and #43 reflect the reviewed owner, website, Windows target, backup, payment, and classroom decisions. On 2026-11-29, #26 was updated to remove backup/restore from its release acceptance while retaining migration recovery and uninstall Keep/Delete. The Wiki already states the same v1 boundary. Other historical issues still need issue-by-issue review; do not treat the entire local manifest as synchronized.

Current data-ownership sequence: #34 produces the path contract, manifest, and service guards while #38 proceeds in parallel; #29 follows both. #12 resolves Electron Local AppData and session paths; #28 secures the root with a Windows DACL before spawning children; #36 consumes the cleanup manifest; #22/#23 own integrated package proof. See [the ownership ticket sequence](data-ownership-ticket-sequence.md). The latest #34 evidence includes direct normal/missing-path native calls plus stubbed helper-branch checks; actual junction behavior, native metadata-query failure, packaged paths, ACLs, user isolation, and race resistance remain unverified. In `apps/api/AGENTS.md`, `.github/skills/implement-guideline/SKILL.md` and `.github/skills/implement-workflow/SKILL.md` resolve relative to `apps/api`; both originals are present at `apps/api/.github/skills/` on `dev` and the #34 branch. The earlier 404 checked at the repository root, so no guide restoration was needed. The Express source change is pushed at commit `deac202`; all #34 acceptance criteria remain open.

## Plan completion rule

Before implementation starts for a new building step, add `docs/plan/<step>.md` with a Mermaid flow diagram, current state, prerequisites, exact implementation steps, acceptance evidence, and unresolved decisions. Keep code changes, plan status, GitHub issue state, and project-board fields aligned; never infer implementation completion from a design document.
