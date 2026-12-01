# Windows desktop distribution assembly (#23)

The Windows build assembles the Electron host and the local runtime into a single directory. The installer will consume this directory. Record the SHA-256 and byte count of every payload file so the build can check the candidate again after relocation.

```mermaid
flowchart TD
  E[Pinned Windows x64 Electron distribution] --> S[Stage Dozu executable and Electron app]
  C[Prepared Node, PostgreSQL, embedding, API, and web inputs] --> R[Copy components into resources runtime]
  L[Component licenses] --> R
  S --> I[Generate payload SHA-256 inventory]
  R --> I
  I --> V[Relocate and verify the staged directory]
  V --> P[Build and sign the Windows installer]
  P --> F[Validate fresh install, upgrade, and Keep or Delete on uninstall]
```

Run on Windows x64 using the pinned Node toolchain. Prepare `inputs.json` with the following keys. Verify each prepared input against its source or build evidence before assembly.

| Key | Input |
| --- | --- |
| `electron` | Extracted Windows x64 Electron distribution with its notices |
| `node` | Extracted Windows x64 Node distribution. Assembly selects `node.exe` and its license. |
| `postgresql` | Prepared UTF-8-enabled PostgreSQL runtime directory |
| `postgresqlLicense` | PostgreSQL `COPYRIGHT` file from the matching source |
| `embedding` | Prepared CPython, FastAPI, and pinned Torch model component |
| `embeddingLicenses` | `services/embedding/packaging/licenses` with provenance |
| `api` | [Relocatable Express package](windows-desktop-api-packaging.md) |
| `web` | [Relocatable Next.js package](windows-desktop-web-packaging.md) |

```powershell
node tooling/assemble-windows-desktop.cjs .\inputs.json .\planning\runtime-manifests\.runs\distribution
node tooling/assemble-windows-desktop.cjs --verify .\planning\runtime-manifests\.runs\distribution
```

The stage destination's parent must already exist in the workspace. Assembly requires a new destination and rejects redirected inputs and environment files. It uses Electron's `resources/app` layout and sets up service paths under `resources/runtime`. The SHA-256 inventory is stored in `resources/distribution-manifest.json` and excludes its own bytes. [Electron application packaging](https://www.electronjs.org/docs/latest/tutorial/application-distribution)

Release acceptance still requires authenticated inputs, the signed installer, the central Microsoft VC++ prerequisite, and Windows install, upgrade, and uninstall tests. The managed development launch uses the same `resources/runtime` layout for integration testing.

## Launch from the packaged layout

```mermaid
flowchart TD
  E[Dozu executable] --> R[Resolve Electron resources path]
  R --> M[Check canonical app and runtime directories]
  M --> H[Check startup files against build inventory]
  H --> S[Start private local PostgreSQL, FastAPI, Express, and Next.js]
  S --> U[Install owner session and open study window]
```

The packaged host uses Electron's resources directory and the Windows Local AppData profile. It ignores development overrides for the runtime, data folder, database, network origins, and owner session. Startup verifies the sizes and SHA-256 hashes of the executable and service entry points, the model manifest, and the API base schema before launching children. The full distribution check runs in the build pipeline. An unsigned build's inventory detects file changes against that inventory. Release trust depends on the signed installer and protecting installed resources from writes by ordinary users. [Electron resources path](https://www.electronjs.org/docs/latest/api/process#processresourcespath-readonly)

## Install path preflight

The initial developer stage exposed a 263-character Transformers source path. The file existed, and Python failed to open it with Windows long paths disabled. Use a short default install path and check any custom destination against the longest staged file and directory paths before extraction. This candidate's longest relative file path is 195 UTF-16 code units, which leaves 63 for the install root under the legacy file path limit. Evaluate the directory creation limit separately and compute both limits from each installer payload. [Windows path limits](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation)

## Central Microsoft VC++ prerequisite

Windows v1 uses the central Microsoft x64 Visual C++ Redistributable. The installer bundles the Microsoft-signed package so prerequisite installation can run offline. It reuses a compatible installed version, runs the bundled installer when needed, and leaves the Microsoft-serviced runtime installed after Dozu uninstall. Dozu setup is elevated because it installs under Program Files. [Microsoft runtime deployment guidance](https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files)

The unsigned 0.1.0 setup bundles version `14.52.37029.0`, 18,863,624 bytes, with SHA-256 `9c02c9ed120f671b900e6b9471d890e3b2414117a7e53f4ae2e855466fa2b7c9`. Windows reported a valid Authenticode signature from Microsoft Corporation. Setup currently uses the bundled version as its minimum. Before release, check that threshold against the final native component toolchains and confirm redistribution terms. Use the [clean Windows test matrix](windows-desktop-nsis.md#clean-windows-prerequisite-matrix) for acceptance. [Microsoft VC++ Redistributable downloads](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist)

## Windows developer verification

The candidate contains 63,883 payload files totaling 2,137,380,933 bytes plus the inventory. Staged Node 22.22.0, PostgreSQL 17.12, and Python 3.13.7 started from the distribution directory. The assembly was relocated to a 62-character Unicode root with Windows long paths disabled. Two Electron fixture runs used the supervisor from the staged app and all services from `resources/runtime`. They passed authenticated Vietnamese embedding, local uploads, queued generation, both locales, browser notification delivery, result replay after restart, and clean PostgreSQL shutdown.

The full payload matched the SHA-256 inventory afterward. A separate test confirmed the verifier rejects a file whose bytes changed while its size stayed the same. The developer fixture reached service readiness in 23.3 seconds with a new database and 18.8 seconds after restart. Installation size and performance measurements and clean Windows setup still need validation.

The actual `Dozu.exe` entry point started twice from the Unicode stage with deliberately invalid development overrides. The study window was created in 25.1 seconds with a fresh Dozu profile and 19.6 seconds on restart. Both runs owned all four staged services, served runtime discovery and the Vietnamese home page, and shut down cleanly after the native window closed. The database cluster identifier was stable across restart. The test profile was archived in the workspace after shutdown.

The host rejects missing or duplicate startup inventory entries, an unexpected app directory, and startup files with modified bytes. The `pg_controldata` diagnostic printed a legacy-code-page warning from the Unicode stage while still returning the identifier. Installer signing, Windows minimum-device timings, and Unicode compatibility of ancillary database tools remain open.

See the [Windows startup plan](windows-desktop-startup.md) for the current service startup order and timing evidence.
