# Windows data ownership implementation plan (#34)

Status: partial. The Express path-guard implementation is pushed on [branch `codex/issue-34-express-path-guards`](https://github.com/Do-Zu/dozu/tree/codex/issue-34-express-path-guards) at [commit `deac202`](https://github.com/Do-Zu/dozu/commit/deac202). [draft PR #60](https://github.com/Do-Zu/dozu/pull/60) is open and mergeable. The FastAPI shared-upload-root change remains in [draft PR #59](https://github.com/Do-Zu/dozu/pull/59), based on `dev`; GitHub reports it mergeable. The staged diff check passed; tests, typecheck, website regression, and packaged Windows acceptance were not run. #28 must pass the same `DOZU_DATA_DIR` and `UPLOAD_DIR` values to both services. Supervisor integration, Windows ACL enforcement, packaged file-boundary proof, uninstall deletion, and native acceptance remain open. Full-app backup/restore is deferred beyond v1; safe in-place upgrades remain required.

## Prerequisites

- #34 defines the data-root, directory ownership, file-reference, cleanup, and uninstall contract, plus API-side canonical path boundaries. #12 resolves the current user's Local AppData root and configures Electron storage; #28 applies and verifies its DACL before child services start. Keep that native ACL proof downstream so #34 remains an executable prerequisite for #29 without a dependency cycle.
- #12 depends on #34 and is the first Electron host that can set local `userData`/`sessionData` and resolve the current user's Local AppData. #28 later integrates that root and ACL result into managed-process startup. Keep #34 independent of both issues; #28 depends on #12 and has downstream dependencies that would make a direct edge cyclic.
- Local database and file-reference consumers (#29 and #18) must use the final manifest paths and provider-neutral references. Full-app backup/restore is not a Windows v1 prerequisite.
- The uninstaller path (#36) must consume the same manifest and ownership root before delete-data acceptance can pass.
- A fresh live read on 2026-11-29 shows #34 has no active direct prerequisite. The #12 and #15 issue relationships retain #4, which is closed with its five top-level acceptance criteria checked and is a satisfied dependency, not a current blocker. Separate P4–P7 package proof remains open under downstream release/platform issues. #34 remains an input to #12 and #29; #28 waits on downstream work, so adding a direct #34 → #28 edge would create a cycle through #29/#8. The #34, #12, #28, and #36 issue descriptions have been updated, and Project #6's #34 Blocker field now separates #34 contract/service work from #22/#23 package evidence.

## Intended write flow

```mermaid
flowchart TD
  I[Windows installer] -->|read-only binaries and models| R[Installed resource directory]
  E[Electron supervisor] -->|resolve current user's Local AppData| D[%LOCALAPPDATA%\\Do-Zu\\Dozu]
  E -->|set desktop profile and absolute data root| A[Managed Express API]
  E -->|start with private cluster path| P[Managed PostgreSQL]
  E -->|same data root and per-launch tokens| M[Managed FastAPI embedding service]
  E -. candidate only, not adopted .-> S[Bootstrap secret input: secure temp or patched initdb]
  S -. candidate --pwfile input .-> P
  P -. candidate cleanup after success or failure .-> S
  A --> V[Validate profile, absolute root, and owned subpath]
  V --> Q{Windows desktop?}
  Q -->|yes, for each existing component| H[CreateFileW no-follow, then query FileAttributeTagInfo]
  H -->|reparse flag absent| C[Create/check app-owned directory]
  H -->|reparse point or query error| X[Reject path]
  Q -->|no| C
  M --> V2[Validate canonical data root before temp/cache writes]
  V2 --> W2{Windows desktop?}
  W2 -->|yes| L2{Drive reports DRIVE_FIXED?}
  L2 -->|yes| T
  L2 -->|no or query fails| X
  W2 -->|no| T
  C -->|upload, generated, log, or conversion write| F[Manifest-owned local files]
  A -->|database records and durable state| P
  M -->|read authorized PDFs only| F
  M -->|temporary files and library caches| T[Manifest-owned tmp and cache]
  U[Uninstaller] -->|Keep data or delete app-owned data| D
  R -. never writable by app user .-> D
```

## PostgreSQL bootstrap secret path — candidate only

The recorded Windows PostgreSQL 17.12 probe found that `initdb --pwfile` could not open a path containing Vietnamese characters. A randomly named, exclusive password file under an ASCII-resolvable Windows temporary directory is a research candidate only. Both the ASCII temporary-file route and an app-root route requiring a reproducible wide-path `initdb` build are recorded in `candidateTransientArtifacts` in [`planning/data-ownership/manifest.json`](../../planning/data-ownership/manifest.json), separately from active owned paths and cleanup targets. Their exact path, ACL, owner, lifetime, cleanup, and standard-user behavior remain unapproved. Per-launch instance IDs are not stable across restarts; if either route is selected, stale cleanup must use bounded enumeration under its exact dedicated `postgres-initdb` directory, validate ownership/ACL, and confirm no managed `initdb` process remains. Do not implement either route until #29 selects and proves it and #34 promotes the selected path into active ownership rules. The wide-path build would add PostgreSQL patch, rebuild, provenance, licensing, and security-update maintenance. #29 should prove the protected stock-PostgreSQL temp-file route first, then assess the wide-path build only if the stock route cannot meet its path, DACL, and crash-cleanup requirements. This sets investigation order only; neither route is selected for release. Whichever route is selected, packaged Windows 10/11 proof must show successful initialization under the Unicode-capable per-user data root and access-controlled cleanup after success, failure, forced termination, next-launch stale-file recovery, and uninstall. See the [#29 initdb gate](local-database-and-durable-jobs.md#windows-initdb-secret-file-path-gate).

## Ownership decisions

- Use `%LOCALAPPDATA%\Do-Zu\Dozu` for mutable per-user application data. Resolve `FOLDERID_LocalAppData` or the OS-provided `LOCALAPPDATA` value; do not derive it from Electron's `app.getPath('appData')`, which maps to roaming `%APPDATA%` on Windows. Set Electron `userData` and `sessionData` beneath the owned local root before the app is ready.
- Keep immutable installed resources separate and read-only to the ordinary app process. The supervisor selects only a manifest-listed model for `DOZU_EMBEDDING_MODEL_PATH`; v1 has no user-provided model override. Preserve the website's administrator-configured model path. Never write into the installation directory or fall back to the current working directory in desktop mode.
- Have Electron resolve and pass one canonical absolute `DOZU_DATA_DIR`; set `DOZU_RUNTIME_PROFILE=desktop` for the API. Missing or invalid desktop configuration must fail closed.
- Use the machine-readable inventory in [`planning/data-ownership/manifest.json`](../../planning/data-ownership/manifest.json). The existing [ownership contract](../../planning/data-ownership/README.md) lists per-directory lifecycle, permissions, and uninstall intent. Full-app backup/restore is deferred beyond v1.
- Website deployments retain current working-directory defaults and their current runtime behavior. A desktop path change must not redirect website data.

## Current source implementation evidence

`apps/api/src/config/runtimePaths.config.ts` now defines explicit desktop/website profiles, requires an absolute desktop root, rejects parent-directory components before normalization, checks existing root ancestors for links/non-directory components, resolves app-owned runtime directories beneath that root, and checks directory components while creating them. Desktop mode is selected only by `DOZU_RUNTIME_PROFILE=desktop`; `DOZU_DATA_DIR` alone continues to support website custom-root deployments. Upload and conversion writers use these helpers for desktop directory setup and upload destinations. Existing file reads, avatar deletion, upload cleanup, and conversion inputs/deletes validate canonical containment. Missing-file preflights walk each existing parent before permitting a new output path. The FastAPI desktop launcher shares a path-security helper that rejects raw parent-directory components on the data-root and file-root inputs before `abspath` normalization, as well as Windows device aliases/reserved filename syntax; it checks existing root ancestors for symlinks/junctions/reparse points, keeps temp files and library caches under the same root, provisions its PDF root beneath `DOZU_DATA_DIR`, and rejects reparse-point components again at the local PDF open boundary. On Windows, both launcher and service config now reject network/device data roots and require the root drive to report `DRIVE_FIXED` before any temp/cache provisioning; this is source-level only until packaged Windows acceptance. The FastAPI upload-root subset is in draft PR #59; Express changes are pushed at commit `deac202`.

**Source operation inventory — 2026-11-28:** A static sweep covered direct Node filesystem operations under `apps/api/src` and Python `pathlib` file/directory operations under `services/embedding`, plus higher-level file sinks. Retained Express file reads, streams, writes, deletes, conversion output creation, avatar cleanup, and disk-backed Multer destinations use the owned-path helpers at the operation or destination boundary; embedding PDF opens and temporary/cache directory creation use the Python path-security helpers. Winston file transports use `runtimePaths.logs`; desktop mode validates each log leaf with `assertOwnedDataFilePath` before Winston opens it, and API initialization creates/checks the parent directory. Media-transcription uploads use memory-backed Multer storage. The legacy `whisper/local` writer has no callers in the API route graph. No additional uncovered retained API/embedding data sink appeared in this source sweep. This is inventory evidence only: Electron/PostgreSQL/runtime-created paths still need reconciliation, and it does not prove packaged behavior, eliminate same-user path replacement races, or verify ACLs.

**Windows reparse-point acceptance remains open:** `apps/api/src/config/windowsReparsePoint.config.ts` now loads Koffi lazily on Windows and calls `CreateFileW` with `FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_BACKUP_SEMANTICS`, then queries `GetFileInformationByHandleEx(FileAttributeTagInfo)` and rejects `FileAttributes & 0x400`. It passes an ordinary resolved Win32 path, matching the Node `lstat`/`realpath` path form; it intentionally does not add the `\\?\` namespace because that changes trailing-dot/space parsing. The API path walk applies the query to the volume root and each existing component. Koffi is pinned at 3.3.8. The current Node process loaded its native module, but no Win32 path query or packaged Electron runtime has been exercised. Long-path behavior is also unverified; native query errors fail closed. The check opens and closes one component handle at a time; it does not bind a later Node file operation to that handle, so the same-user check/use race remains. Device namespace prefixes are rejected before lexical containment. The FastAPI helper's `st_file_attributes` check is separate evidence and does not establish Windows API coverage for Express. If this FFI fails native security review or packaging, replace it with an app-owned Node-API addon. Do not shell out to PowerShell or use WMI for per-file guards. See [Windows file attribute constants](https://learn.microsoft.com/en-us/windows/win32/fileio/file-attribute-constants), [FILE_ATTRIBUTE_TAG_INFO](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_attribute_tag_info), [CreateFileW flags and directory handles](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew), [GetFileInformationByHandleEx](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-getfileinformationbyhandleex), [reparse-point operations](https://learn.microsoft.com/en-us/windows/win32/fileio/reparse-point-operations), [Koffi platform support](https://koffi.dev/), [Koffi Windows declarations](https://koffi.dev/start), and [Node.js filesystem API](https://nodejs.org/api/fs.html#class-fsstats).

**Native declaration review — 2026-11-28:** The checked-in FFI shape matches the public interfaces: `CreateFileW` allows zero desired access for metadata queries, `FileAttributeTagInfo` is a two-`DWORD` output structure, and Koffi supports an output pointer to a struct while representing opaque handles as `BigInt`. This is ABI-shape review only; it does not prove the call succeeds on target Windows filesystems or in a packaged Electron process. See [CreateFileW access semantics](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew), [FileAttributeTagInfo layout](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_attribute_tag_info), [Koffi output parameters](https://koffi.dev/output), and [Koffi pointer types](https://koffi.dev/pointers).

**Long-path support is not an accepted v1 criterion yet:** Microsoft's ordinary Win32 APIs have a 260-character `MAX_PATH` limit unless the process is `longPathAware` and the machine/group policy enables long paths; the extended `\\?\` form permits longer paths but changes normal Win32 name parsing. The current guard uses ordinary paths and fails closed if `CreateFileW` rejects a long path. If the user promotes paths beyond `MAX_PATH` into v1 scope, resolve the manifest/policy or canonical extended-path strategy and prove it preserves Node/native identity for trailing-dot/space names before implementation. See [Microsoft's path-length requirements](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation).

The API rejects UNC shares and uses `GetDriveTypeW` to reject mapped network drives, unknown roots, and non-fixed Windows volumes before provisioning desktop data. Express and FastAPI path components both reject DOS and console device aliases (`CON`, `NUL`, `CONIN$`, `CONOUT$`, `COM1`–`COM9`, `LPT1`–`LPT9`, including superscript-digit variants), alternate data stream colons, reserved filename characters, and trailing periods/spaces before containment checks. This avoids names whose Win32 interpretation can alias a device or differ from the ordinary path string. See [Windows file and path naming rules](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file) and [DOS device-name detection](https://learn.microsoft.com/en-us/windows/win32/devnotes/rtlisdosdevicename_u). These guards are source-level progress only; the packaged Windows behavior remains unverified. The Electron host must still resolve the approved Local AppData root and enforce the Windows DACL. See [GetDriveTypeW](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-getdrivetypew).

Exercise this volume guard in both the FastAPI launcher and service configuration on packaged Windows:

| Input or condition | Expected result |
| --- | --- |
| Canonical `%LOCALAPPDATA%/Do-Zu/Dozu` on a fixed local drive | Continue to existing-directory and ownership checks |
| Any desktop root or owned path containing a `..` component, even if normalization would stay inside the root | Reject before path normalization |
| Owned component named `NUL`, `CONIN$`, `COM1`, `LPT¹`, or another reserved DOS/console device alias | Reject before opening or creating the path |
| Owned component using an alternate data stream colon, reserved Windows filename character, or trailing period/space | Reject before opening or creating the path |
| UNC path or Windows device namespace | Reject before creating temp/cache directories |
| Mapped network drive reported as `DRIVE_REMOTE` | Reject before creating temp/cache directories |
| Removable, optical, RAM disk, unknown, or invalid drive type | Reject; accept only `DRIVE_FIXED` |
| `GetDriveTypeW` cannot load or query | Fail closed before creating temp/cache directories |
| Fixed drive root with a junction or other reparse point beneath it | Reject in the existing component-by-component path walk |

### Production file-operation source audit

The current source review found the following active API file flows and recorded these remaining boundary follow-ups:

| File flow | Current desktop boundary | Remaining proof or owner |
| --- | --- | --- |
| Main, generate, and conversion Multer uploads (`apps/api/src/middleware/upload.middleware.ts`, `apps/api/src/controllers/generate/v1/generate.controller.ts`, `apps/api/src/services/uploads/files/upload.file.service.ts`, `apps/api/src/middleware/storage/convert-upload.middleware.ts`) | Each resolves its destination from the runtime profile and calls `ensureOwnedDataDirectory` before Multer writes; converted-upload inputs and conversion staging use separate manifest paths. | Multer opens the leaf after the preflight, so packaged ACL and same-user replacement behavior remain to be assessed. |
| Conversion file save/read/delete (`apps/api/src/services/convert/file.service.ts`) | Desktop save/read validate their paths immediately before the direct file operation; delete validates the raw relative input before resolution, checks the resolved file stays under its specific conversion root, then repeats the owned-file check before unlink. `fileExists` also rejects paths outside the desktop root. | The path check is not an OS handle bound to the later Node operation. |
| LibreOffice and URL-to-PDF conversion (`apps/api/src/services/convert/strategies/base-converter.strategy.ts`, `libreoffice-converter.strategy.ts`, `url-converter.strategy.ts`) | Desktop inputs are canonicalized and restricted to the owned conversion upload directory; LibreOffice rechecks its input immediately before stream creation and output immediately before writing. Puppeteer URL-to-PDF conversion now rechecks the output after page navigation and immediately before passing the path to `page.pdf`. Outputs are confined beneath the app data root and their parent is provisioned before write. | The configured Gotenberg URL may be remote; local native conversion/resource closure belongs to #32. These validations remain path preflights and do not bind Puppeteer's later write to a checked OS handle. |
| Avatar deletion and temporary upload cleanup (`apps/api/src/services/profile/profile.service.ts`, `apps/api/src/controllers/uploads/upload.file.controller.ts`) | Desktop avatar cleanup validates the stored upload-relative path before resolution, checks the result stays under the uploads directory, then checks the owned file immediately before unlink; temporary upload cleanup repeats its check after existence checking and before unlink. | These checks remain preflights; #18 owns durable opaque file references and provider routing. |
| Upload service read/delete and text/PDF/stream reads (`apps/api/src/services/uploads/files/upload.file.service.ts`, `apps/api/src/utils/file/file.util.ts`) | Desktop `getFileContent` rechecks after `existsSync`; cleanup/delete paths recheck immediately before `unlinkSync`; text, PDF, fallback, and stream helpers resolve the owned path immediately before each read/open. | These checks remain path preflights and are not bound to the later OS handle. Runtime/ACL verification and the same-user replacement race remain open. |
| Mindmap generation (`apps/api/src/services/generative/v3/mindmap.generate.service.ts`) | Desktop paths are revalidated immediately before metadata `statSync`, large-file `openSync`, and the private JSON `readFileSync`; shared text/PDF reads have their own sink-level guards. | The checks are not bound to the later OS handle, so the same-user replacement race remains. `readJSONFile` has no caller today but now enforces the same boundary if used later. |
| Local Whisper subtitle writer (`apps/api/src/features/whisper/local/whisper.service.ts`) | Not part of the desktop v1 path; speech-to-text is excluded. | Guard or remove this writer before any desktop route enables local speech-to-text. |

This is a source-level call-chain review, not evidence that packaged paths, native Windows permissions, or actual filesystem operations pass acceptance. The identified mindmap, text/PDF/stream, upload, conversion, and avatar sinks now revalidate their desktop paths at the operation boundary. The private mindmap JSON reader has no caller but is guarded if used later. These path checks do not bind a later Node operation to the checked OS handle or eliminate a same-user replacement race; the full API operation inventory, supervisor-owned DACL, and packaged Windows proof remain open under #12/#28 and downstream release work.

## Acceptance status by requirement

| #34 requirement                                      | Current evidence                                                                                                                                     | Remaining work                                                                                                                                                                                       |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows local root and immutable installed resources | The manifest defines `%LOCALAPPDATA%\Do-Zu\Dozu`; API requires the explicit desktop profile and absolute data root                                   | Electron Local AppData resolver, root provisioning before children, read-only packaged-resource proof                                                                                                |
| Persistent/transient ownership inventory             | Manifest covers PostgreSQL, files, jobs, owner profile, Electron session, logs, cache, temp, update staging, credentials, and external user paths; frontend source audit identified durable local quiz/game state, auth/profile state, and IndexedDB audio Blobs | Verify Electron `sessionData` is set beneath the owned root, measure it for storage reporting, prove Keep/Delete, and ensure desktop does not persist website bearer tokens; reconcile PostgreSQL and runtime-created paths                                      |
| Permissions and canonical path boundaries            | Express and FastAPI source helpers perform component/link checks; retained API/embedding sinks are inventoried; both desktop services reject UNC/device roots and require a fixed Windows volume; the Node API queries `FILE_ATTRIBUTE_REPARSE_POINT` per existing component | Exercise native volume/reparse checks in the packaged Windows runtime; apply and verify Windows DACLs, bind validation to actual operations where possible, and assess remaining races/multiple OS accounts |
| App-owned vs external paths                          | Manifest separates user-selected imports/exports from owned storage and prohibits cleanup of external paths                                          | Prove UI and cleanup consumers enforce the separation                                                                                                                                                |
| Storage location/size and uninstall                  | Machine-readable inventory and lifecycle rules are documented                                                                                        | Build storage reporting and Keep/Delete uninstall behavior; backup/restore is deferred beyond v1                                                                                                     |
| Website compatibility                                | Desktop requires an explicit profile; website `DOZU_DATA_DIR` behavior remains separate in code review                                               | Run website build/runtime regression after dependencies and integration are ready                                                                                                                    |

No row above passes #34 acceptance by documentation alone. The FastAPI upload-root subset is committed on draft PR #59 but has no runtime-test or packaged evidence. Express changes are committed at `deac202`; API/FastAPI website regression, runtime, and packaged Windows evidence remain open.

This is not yet a Windows security proof. Source-level path checks happen before the filesystem operation and do not eliminate a same-user replacement race. The implementation does not apply or verify a per-user Windows ACL, and packaged consumers have not been proven to preserve the canonical boundary. Treat the manifest's unpassed statuses as authoritative.

## Implementation steps

1. Reconcile every mutable path in the manifest against actual API, Next.js, Electron, PostgreSQL, and FastAPI writes.
2. In #12, resolve the current user's Windows Local AppData known folder and set Electron `userData`/`sessionData` before readiness. In #28, provision that root and enforce a DACL for the current user's SID and the minimum required system principals before starting child processes.
3. Provision the root and its ACLs before child startup. Pass the same root, desktop profile, per-launch instance ID/tokens, discovered ports, and read-only model path to supervised processes. The embedding launcher creates and validates its own in-root PDF, temp, and cache directories; the PDF reader walks and rejects linked/reparse components immediately before opening a local file. Set `DOZU_EMBEDDING_FILE_ROOT` to the exact Express upload directory, including any permitted override. Capture child output under app-owned logs and remove instance temp data only after its process stops.
4. Centralize path construction and directory creation. Reject traversal, absolute overrides outside the root, reparse-point escapes, and files/links where a directory is required. Pass the same `DOZU_DATA_DIR` to FastAPI and constrain its PDF file root to `files/uploads` (or the exact same configured Express uploads directory) under that root.
5. Audit every file open, stream, rename, and delete. Bind path validation to the actual file operation where platform APIs permit; otherwise document and test the remaining race boundary.
6. Route uploads, generated content, conversion output, logs, model/cache paths, and temporary files to the correct manifest-owned locations. Keep ephemeral data separate from durable data.
7. Keep upgrades data-safe through reviewed/restartable migrations; do not add a full-app backup/restore flow in v1.
8. Make the uninstaller stop owned processes and offer Keep data / Delete Do-Zu Desktop data. Delete only manifest-owned paths and Do-Zu-scoped credentials, report partial cleanup, and never remove external user paths.
9. Expose the actual data location and storage usage in the UI. Report permission, low-disk, locked-file, and partial-cleanup failures clearly.
10. Validate Unicode and spaces, fresh profile, path escapes, access denied, reparse points, multiple Windows users, data-safe upgrade behavior, and both uninstall choices on clean Windows 10 22H2 and Windows 11 x64 targets.

## Acceptance evidence

- Packaged desktop launch proves every mutable path is beneath the resolved Local AppData root and installed resources remain unchanged.
- A second Windows account cannot read another user's application data by default.
- Adversarial path tests cover traversal, absolute path override, symlink/junction/reparse cases, Unicode, spaces, and file/directory confusion.
- Restart and supported upgrades preserve the exact database-to-file references.
- Both uninstall choices are observed on clean targets; the delete path removes all owned data and scoped credentials and reports anything it could not remove.
- Existing website path defaults and website upload behavior still work.

## Verification sequence (planned, not run)

| Gate | Cases to prove | Required evidence | Owner |
| --- | --- | --- | --- |
| Runtime profile and path contract | Desktop fails without an explicit desktop profile or absolute owned root; raw `..`, sibling/absolute escapes, device namespaces, UNC/mapped roots, and non-fixed Windows volumes fail closed. Website cwd defaults, custom `DOZU_DATA_DIR`, and legacy path overrides retain their current behavior. | Focused config/path cases plus a website-profile regression result; keep acceptance unchecked until executed. | #34 implementation; #22 release evidence |
| Component and native reparse checks | Existing ordinary directories pass; file-as-directory, symlink, junction, and other reparse components fail; native metadata-query failures reject and close handles. Include Unicode/space paths and long-path cases on real NTFS. | Real Windows native calls and junction fixtures. Stubbed Koffi responses are helper-branch evidence only, not OS acceptance. | #34 implementation; #22/#23 packaged proof |
| API file operations | Exercise upload destinations, reads/streams, generated output, conversion input/output/delete, avatar cleanup, logs, and missing-leaf handling against inside-root and outside-root fixtures. Include component replacement between validation and use to characterize the remaining race boundary. | Operation-level results for retained sinks; record any handle-bound security gap instead of counting a preflight as race resistance. | #34/#18; packaged integration under #22/#23 |
| FastAPI and shared file root | The launcher keeps temp/cache under the data root, aligns its PDF root with the Express uploads directory, rejects unauthorized local PDFs, and accepts only the configured authenticated loopback URL without redirects or proxy-environment routing. | Python configuration and process-level local-PDF evidence, including oversized files and link/reparse fixtures. | #34/#8; service supervision under #28 |
| Packaged ownership and lifecycle | Electron resolves the current user's Local AppData before child startup; DACLs isolate another OS account; installed resources stay immutable; restart/update preserve records and file references; Keep retains data; Delete removes only manifest-owned paths and scoped credentials. | Clean Windows 10 22H2 and Windows 11 installer runs under standard-user and second-account conditions, with captured paths, ACLs, hashes, migration results, and uninstall outcomes. | #12/#28/#23/#25/#36; release evidence under #22 |

```mermaid
flowchart LR
  A[Profile and lexical path cases] --> B[Real Windows component and reparse checks]
  B --> C[API and FastAPI file-operation cases]
  C --> D[Electron root and ACL integration]
  D --> E[Packaged upgrade and Keep/Delete runs]
  W[Website path/upload regression] --- A
  R[Record unresolved handle-bound races] --- C
```

## Scope gates

Keep macOS and Linux path rules as future-platform design only until each has a native implementation and acceptance run. A code-level path helper or manifest entry alone does not pass #34.

## Evidence log — 2026-11-29

**FastAPI shared upload root:** Draft [PR #59](https://github.com/Do-Zu/dozu/pull/59) isolates five FastAPI files on a clean branch based on `dev`. The desktop launcher resolves `UPLOAD_DIR` relative to `DOZU_DATA_DIR`, rejects an independent `DOZU_EMBEDDING_FILE_ROOT` that does not match, provisions the shared PDF directory beneath the owned root, and checks local PDF path components before opening. It also places embedding temp/cache directories beneath the same data root. `git show --check` passed; tests and typecheck were not run. #28 must propagate identical data/upload roots to Express and FastAPI. Website regression, operation-level path cases, Windows ACL/reparse/volume behavior, and packaged acceptance remain unverified; this partial change does not close #34.

The direct `assertNotWindowsReparsePoint` implementation ran on Windows x64 with Node v22.22.0 and Koffi 3.3.8 from the API worktree. A normal existing directory was accepted after the native file-attribute call succeeded. A missing path was rejected closed at `CreateFileW` with Win32 error 2, before `GetFileInformationByHandleEx` ran. Stubbed Koffi bindings exercised the actual helper branches for a synthetic reparse attribute and metadata-query error 5; both rejected the path and closed the handle once. These mock-only checks validate helper branching, not Windows API behavior. The machine-readable record is [#34 Windows path evidence](https://github.com/Do-Zu/dozu/issues/34).

This is partial developer-host evidence, not a packaged Electron or installer acceptance run. Creating a junction fixture returned `Access is denied` both in the workspace and in the temporary directory. Real reparse-point rejection and native metadata-query failure handling remain unverified, as do packaged path behavior, Windows ACLs, user isolation, and the same-user replacement race. Keep #34 In Progress until those gates have real evidence.
