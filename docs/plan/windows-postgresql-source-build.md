# PostgreSQL UTF-8 source preparation (#29, #38)

The Unicode lifecycle probe used disposable copies of the vendor binaries. Prepare an independent PostgreSQL build from the pinned source archive for production. The preparation command checks the archive hash, extracts a new source tree, and adds an MSVC linker manifest input for `initdb`, `postgres`, and `pg_ctl`. It records the before and after hashes of the Meson definitions. The vendor-signed archive stays intact. [Native Unicode and migration evidence](https://github.com/Do-Zu/dozu/blob/codex/issue-18-local-upload-records/docs/plan/windows-postgresql-utf8.md)

```mermaid
flowchart TD
  A[Verify pinned PostgreSQL 17.12 source archive] --> P[Prepare a fresh source tree and record overlay hashes]
  P --> B[Build and stage with pinned Windows x64 MSVC tools]
  B --> M[Extract and verify the three embedded manifests]
  M --> T[Run Unicode initialization and restart on Windows 10 and 11]
  T --> R[Record dependencies, provenance, licenses and signing]
```

From the repository root, using Python 3.12 or later:

```powershell
python planning/runtime-manifests/prepare_postgres_utf8_source.py '<source archive>' 'planning/runtime-manifests/.runs/postgresql-utf8-source'
```

Use a fresh output path inside the repository. From an x64 Visual Studio developer environment, configure the prepared source with Meson and compile the PostgreSQL runtime. Stage the install tree, extract manifest resource 1 from each named executable with the Windows SDK manifest tool, and verify `activeCodePage` is `UTF-8`. Run the Unicode cluster startup, shutdown, restart, and migrations without relying on the developer machine’s runtimes. [MSVC manifest linker options](https://learn.microsoft.com/en-us/cpp/build/reference/manifestinput-specify-manifest-input?view=msvc-170)

The source overlay still needs a pinned compiler, SDK, Meson, Ninja, and dependency inventory, plus a successful native build and release review. Earlier results establish the behavior of the manifest on the probe binaries only.
