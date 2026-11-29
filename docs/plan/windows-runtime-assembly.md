# Windows runtime assembly and verification plan (#38)

Status: candidate inventories exist, but this worktree has no complete Do-Zu Electron package. The preserved frontend also has no completed runtime-local API-origin path yet, so it cannot be safely packaged as a desktop build. Koffi's Windows x64 PE and MIT notice are recorded as source/developer-host evidence only. Do not call the candidate inventory a release payload or mark #38 acceptance complete.

## Scope and boundaries

- First release target is Windows x64: Windows 10 22H2 compatibility and Windows 11 primary; NSIS is the primary installer and MSI remains optional.
- Electron supervises standalone Node children for the preserved Next.js UI and Express API, plus the local FastAPI embedding service and private PostgreSQL. Native Node modules must load in the standalone Node child that owns them, not in Electron's different ABI process.
- Bundle immutable executables, model files, frontend assets, conversion/browser resources, and notices separately from the per-user data root defined by [Windows data ownership](windows-data-ownership.md).
- Website deployment remains a separate runtime profile. Its existing hosted database, R2 behavior, and Redis queue/cache are unchanged by desktop packaging.
- The desktop does not require a central Do-Zu server, cloud database, sync service, or user-installed runtimes. Real third-party APIs may use the internet when their existing feature requires them.
- Full-app backup/restore is deferred beyond v1. Data-safe upgrades and uninstall Keep/Delete remain required; see [release lifecycle](release-parity-and-lifecycle.md).

## Assembly flow

```mermaid
flowchart TD
  LOCKS[Versioned source locks and approved artifact pins] --> FETCH[Controlled build acquires exact bytes]
  FETCH --> VERIFY[Verify path names, hash, size, architecture, provenance, and notice]
  VERIFY --> ORIGIN[Finish #11 runtime API origin and #40 local backend profile]
  ORIGIN --> BUILD[Build preserved Next.js UI, Express API, and FastAPI service]
  BUILD --> STAGE[Stage immutable Windows runtime tree]
  STAGE --> SCAN[Inventory files, PE imports, native ABIs, and licenses]
  SCAN --> CRT{Licensed CRT source and deployment path approved?}
  CRT -->|no or unknown| FIX[Record failing gate and update owning issue]
  CRT -->|yes| METHOD{Deployment method approved?}
  METHOD -->|central package| DETECT[Check installed x64 CRT version]
  DETECT -->|same or newer| PROBE[Load native modules with standalone Node and scrubbed PATH]
  DETECT -->|missing or older| UAC[Run pinned local vc_redist package with elevation]
  UAC --> PROBE
  METHOD -->|app-local DLLs| PROBE
  PROBE --> SEAL[Generate target manifest and signed-root evidence]
  PROBE -->|native load or FFI call fails| FIX[Record failing gate and update owning issue]
  SEAL --> PACKAGE[Electron/NSIS packages the full local stack]
  PACKAGE --> CLEAN[Install on clean Windows 10 and Windows 11]
  CLEAN --> START[Verify supervision, local readiness, native consumers, and real workflows]
  START --> ACCEPT{All runtime, resource, security, and lifecycle gates pass?}
  ACCEPT -->|yes| RELEASE[Release candidate]
  ACCEPT -->|no| FIX[Record failing gate and update owning issue]
  FIX --> LOCKS
  WEBSITE[Existing website build and deployment] -->|separate profile and resources| WEB[Website remains unchanged]
```

## Prerequisites and gate owners

- #7 supplies the narrowed JavaScript tooling foundation; it does not prove release compatibility.
- #11 must route Axios, uploads, direct fetches, WebSockets, and SSE through one runtime-discovered local API origin or same-origin proxy while preserving website configuration. #40 must provide the local API profile, loopback startup/readiness, and first-owner initialization. These are execution gates for a usable packaged UI, not new GitHub dependency edges from #38.
- #8 owns the retained Windows CPU embedding runtime/model closure used for PDF and YouTube semantic references.
- #29/#30 own the local PostgreSQL schema and PostgreSQL-backed desktop durable-job migration; preserve website Redis behavior.
- #32 owns complete Windows frontend, PDF, browser, conversion, font, and media resources.
- #34 owns the local data-root and path boundary. #12 resolves Electron's current-user Local AppData; #28 applies the user-scoped ACL and supervises local processes.
- #48 reviews the supported versions, security posture, and final production dependency closure.
- #22/#23/#24/#25/#36 own clean release, installer, signing, data-safe upgrade, and uninstall lifecycle evidence.

These are work/gate ownership references, not newly asserted GitHub dependency edges. Keep the issue's live dependency list and Project #6 fields as the tracker authority.

## Frontend and local API package gate

The current frontend source still reads build-time `NEXT_PUBLIC_API_URL` in `apps/web/src/api/axios.ts`, upload/profile services and WebSocket hooks; both SSE hooks separately read `NEXT_PUBLIC_API_STREAM_SSE_URL`. Other callers use hard-coded localhost fallbacks. The current environment has no `NEXT_PUBLIC_API_URL` and `apps/web` has no `.env*` files, so a build now cannot prove that the full UI targets the supervised local API. A fixed build-time URL would also fail the random-port/port-conflict requirement in #11.

Complete #11 before claiming a desktop UI package: route every retained transport through one injected runtime origin or a same-origin local proxy, keep the website's configured origin unchanged, and ensure local browser mode uses the same backend. Complete #40 so the API binds loopback, initializes the personal local owner, exposes readiness, and starts without required publisher credentials. Keep the local service token and launch credentials out of renderer URLs and public frontend configuration. After these gates, build the full web/API/embedding outputs and package the actual staged tree; do not use a preview page as #38 acceptance.

## Implementation sequence

1. Freeze the Windows x64 release scope and selected per-process runtime strategy in `resources/manifests/scope.json` and target manifests.
2. For every shipping component, bind exact version, source, architecture, hash/size, lock integrity, license/notice, and redistribution status. Acquire bytes only on a controlled build host; never fetch runtimes at application startup.
3. Assemble the final production dependency closures for Electron, standalone Node/Next/API, Python/FastAPI/model, PostgreSQL, and retained native resources. Keep development caches, source credentials, and user data outside the staging allowlist.
4. Generate inventories from the exact staged directory: complete file hashes, PE machine/import/delay-import data, resolved native-library origins, package notices, and a signed-root digest. In the standalone Node candidate probe, load Koffi from the installed production package location and call `GetDriveTypeW` through its FFI binding; capture Node ABI, Node-API, return value, and the scrubbed environment. Regenerate snapshots after any dependency or payload change.
5. Integrate the manifest into Electron's immutable resources and have the supervisor verify it before starting children. Reject missing, changed, extra, or wrong-target resources; do not download replacements.
6. Package the NSIS installer and validate install, first launch, restart, upgrade, rollback/recovery, uninstall Keep, and uninstall Delete. Delete only manifest-owned user paths and Do-Zu-scoped credentials after all owned processes stop.
7. Run on clean Windows 10 22H2 and Windows 11 x64 machines with no developer runtimes. Capture process readiness, real retained workflows, native DLL load origins, licensing notices, installer/installed size, memory, and startup timings against the accepted #8 resource contract.
8. Update #38 evidence and Project #6 only from verified package/clean-machine results. Keep every acceptance box unchecked until its full criterion is proven.

## Current evidence and limitations

- A later developer-host inventory recorded in this plan reports 457 PE files, including `@koromix/koffi-win32-x64@3.3.8`; the Koffi record binds `win32_x64/koffi.node` to its hash, machine, imports, and pnpm integrity. The MIT notice is recorded in `resources/manifests/license-evidence.json`. The inventory file is not present in this documentation checkout, so that count is a recorded report rather than a regenerable result here. It is not the same snapshot as the manifest currently pinned by PR #58.
- The Windows resource-inventory helper now rejects Windows-invalid filename characters, control characters, and DOS/console device names in every target path component before creating or verifying a `win32-x64` inventory. This protects manifest path safety; it does not prove a final staged package or its runtime behavior.
- File SHA-256 calculation now reads in 1 MiB chunks rather than loading each complete resource into memory, which keeps large model inventory generation bounded in memory.
- Manifest creation now canonicalizes the destination's parent directory before confirming the inventory output stays outside the immutable resource root, preventing a symlinked parent from redirecting the write into that root. This is source-level build-host validation and does not cover concurrent parent replacement.
- On 2026-11-28, the installed workspace module was reconciled against that record: `koffi.node` is 1,060,352 bytes with SHA-256 `b3d02113959ead19111ce8f4042829f7fe8b88f9c829bdb333d93c2c7ef484e4`; both values match the manifest. The MIT notice file SHA-256 `22bcbbbacd739b026a8dc484f62a31484ce4c4e31f3408b60b29b4e41d62b290` matches its evidence record, and the native package integrity matches `pnpm-lock.yaml`. This validates the developer workspace artifact and records only; it does not prove installer inclusion or redistribution rights.
- `the Koffi host probe tracked in #38` passed on the current Windows developer host. The pinned standalone Node candidate loaded the Koffi Windows x64 module, reported Node ABI 127/Node-API 10, and called `GetDriveTypeW` successfully (`DRIVE_FIXED`, 3). Sanitized output is in [#38 runtime evidence](https://github.com/Do-Zu/dozu/issues/38); it records relative component paths and hashes rather than the developer account path. The probe uses a scrubbed `PATH` and stages only the manifest-approved Node executable and license when needed. This is host candidate evidence, not a packaged Do-Zu or clean-machine result. The full inspection still needs the other pinned runtime inputs.
- PR #58 at `ec9f59b` contains a separate 456-file developer-host inventory that predates Koffi. Its exact candidate manifest is [`native-windows-x64.json`](https://github.com/Do-Zu/dozu/blob/ec9f59bda0e9ced986ed73c9c5a3b4471fa58ded/resources/manifests/native-windows-x64.json). Do not combine the 456 and 457 counts as one snapshot; regenerate the final inventory from the exact staged release payload. `resources/manifests/application-resources.json` is a frozen source/build snapshot; the current worktree lacks the recorded built static directory and installed PDF.js module, so it cannot be regenerated as current payload evidence.
- There is no completed `apps/desktop` package or Do-Zu Electron installer in this worktree. Koffi package inclusion, final standalone-Node loading, full production import/notice closure, signed-resource enforcement, clean Windows 10/11 behavior, and whole-app size/startup/memory are therefore unverified.
- Candidate/host probes do not satisfy release acceptance. In particular, a static PE scan does not prove dynamic library resolution, an installed Electron sample is not the Do-Zu application, and successful component probes do not establish full-stack readiness.

### Microsoft CRT redistribution gate — reviewed 2026-11-29

- PR #58's [`microsoft-crt-candidate.json`](https://github.com/Do-Zu/dozu/blob/ec9f59bda0e9ced986ed73c9c5a3b4471fa58ded/resources/manifests/microsoft-crt-candidate.json) is explicitly candidate-only and not redistributed. It inventories ten x64 DLLs from `Visual Studio 18 Community/VC/Redist/MSVC/14.44.35112/x64/Microsoft.VC143.CRT`; each file reports product version `14.44.35211.0`, a SHA-256, and a valid Microsoft Authenticode signature. The path identifies a developer-machine installation, not a reproducible release artifact or a pinned installer prerequisite.
- The candidate branch has no CRT row in `license-evidence.json`; its `allBundledDependencyLicensesReviewed` flags are false. `targets/win32-x64.json` has no installed-resource manifest or clean-machine results, and its CRT/loader gate remains open. A file hash and valid Microsoft signature prove identity/integrity evidence for those files, not Do-Zu's redistribution permission or clean-target loading.
- Microsoft's current [Visual Studio 2026 distributable-code list](https://learn.microsoft.com/en-us/visualstudio/releases/2026/redistribution) allows licensed Visual Studio users to redistribute unmodified files from `VC\redist`, subject to the applicable edition's license terms, and excludes `debug_nonredist`. Microsoft's [redistribution guidance](https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files?view=msvc-170) says runtime redistribution is limited to licensed Visual Studio users; central `vc_redist` deployment lets Microsoft service runtime files independently, while application-local deployment is also available. These sources make the candidate directory plausible, but the repo does not include the exact installed edition/license evidence or a file-by-file REDIST review. This is not legal clearance.
- The Visual Studio 2026 REDIST page names Community, Professional, Enterprise, and Build Tools license terms and permits covered `VC\redist` files only when the distributing party has a validly licensed edition and complies with its terms. Microsoft's [Visual Studio licensing guidance](https://www.microsoft.com/licensing/guidance/Visual-Studio) says Community use is limited to users who meet its license conditions. Therefore an installed `Visual Studio 18 Community` path or a signed Microsoft binary alone does not prove Do-Zu's eligibility to redistribute it. Before release, record which valid license/edition is relied on, confirm that its user and organization qualify for the intended use, bind each shipped runtime to the applicable REDIST entry, and confirm copied files are unmodified and outside excluded paths. Do not record personal license keys or credentials in the repository.
- Microsoft's [Visual Studio Community 2026 EULA](https://visualstudio.microsoft.com/license-terms/vs2026-ga-community/) is published as a DOCX. The official license directory and REDIST link were verified, but the browser text reader exposed only the embedded-document placeholder; the exact EULA clauses have not yet been reviewed. Keep clause-specific redistribution review open rather than inferring it from the REDIST page alone.
- **Preferred packaging candidate for evaluation:** bundle the exact, supported x64 `vc_redist` package inside the NSIS installer and execute it locally; pin the package version/hash and license evidence at release assembly. This avoids a first-run runtime download and lets Microsoft service the central runtime. Confirm whether installer elevation is acceptable. If v1 must stay per-user with no elevation, evaluate app-local unmodified DLL deployment instead and record the servicing/update tradeoff; do not select either path from the current inventory alone.
- Microsoft's current [deployment guidance](https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files?view=msvc-170) recommends central deployment with the redistributable package; merge modules are deprecated. Central deployment allows Microsoft to service the shared runtime and means Do-Zu uninstall must never remove it. With app-local deployment, Do-Zu owns security servicing and must ship updated DLLs with app releases. App-local deployment can avoid an administrator install in some configurations, but does not remove the licensing gate.
- **Versioned package candidate for verification only (reviewed 2026-11-29):** Microsoft's troubleshooting page lists `https://aka.ms/vs/18/release/14.50.35719/VC_redist.x64.exe` as an example versioned x64 download for v14.50. Microsoft's lifecycle FAQ lists v14.50.35710 as shipped with Visual Studio 2026, recommends the latest v14 redistributable for compatible MSVC applications, and lists that release line through 2028-11-14. The URL is not evidence that the bytes, signature, package version, license terms, or toolchain compatibility have been verified for Do-Zu. A controlled build must download the exact versioned package from Microsoft, calculate and pin its SHA-256 and size, verify the Microsoft signature and version, and review it against the actual native production closure and #48 security baseline. Do not use a mutable `latest` alias for a release artifact.
- If central deployment is selected, installer logic must inspect the installed x64 runtime version and skip installation when an equal or newer compatible version is already present; Microsoft's guidance requires avoiding downgrades. The bundled installer can run without downloading at first launch, but installing a missing/outdated machine-wide runtime requires elevation/UAC. Example switches are `/install /passive /norestart`; verify behavior and exit/reboot codes on clean Windows targets before release.
- The installer elevation decision is still pending. If the product requires a per-user, no-elevation installation, validate the app-local option as a distinct packaging and security gate rather than silently switching deployment method. Do not remove a shared, centrally installed VC runtime during uninstall.
- Before closing this gate, map the actual staged native imports to the required CRT files; record the licensed source and REDIST basis; include the exact x64 runtime artifact, version, hash, and notices in the release SBOM; and trace loader resolution for Electron, Node/native modules, Python/Torch, and PostgreSQL on clean Windows 10 22H2 and Windows 11 x64 machines without Visual Studio or a developer runtime installed.

## Acceptance evidence

For each #38 criterion, attach exact artifact hashes and a reproducible command/result. Require: complete target production SBOM and notices; validated redistribution rights; installed-resource tamper detection; proof no source credentials or user data enter the installer; clean Windows 10/11 native load and actual-feature evidence; and safe upgrade/uninstall behavior. Record missing evidence as a named gate with an owner instead of inferring success from a manifest or build.

Detailed runtime, resource, checksum, and licensing gates remain tracked under [#38](https://github.com/Do-Zu/dozu/issues/38) and the queue choice under [#30](https://github.com/Do-Zu/dozu/issues/30). The audit and packaging options are also in the [project Wiki CRT gate](https://github.com/Do-Zu/dozu/wiki/Desktop-Architecture-and-Roadmap#windows-crt-redistribution-gate--2026-11-29). Microsoft maintains the supported [Visual C++ Redistributable downloads](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist/); select and pin the Windows x64 package against the production toolchain/security baseline rather than relying on whatever happens to be installed on the build host.
