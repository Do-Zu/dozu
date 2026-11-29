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

Use a fresh output path inside the repository. In an x64 Visual Studio developer environment, set `$source` to the prepared PostgreSQL source directory, `$build` to an empty build directory, and `$stage` to an empty installation staging directory.

```powershell
meson setup $build $source --buildtype=release --wrap-mode=nodownload -Dauto_features=disabled -Dssl=none
meson compile -C $build -j 8
meson install -C $build --no-rebuild --destdir $stage
```

This configuration is for a development build of the private loopback database. Optional components and TLS are disabled. Use the build's install tree to verify manifest resource 1 from each named executable with the Windows SDK manifest tool. Then repeat the Unicode cluster startup, shutdown, restart, and migration checks. [PostgreSQL Meson build reference](https://www.postgresql.org/docs/17/install-meson.html) · [MSVC manifest linker options](https://learn.microsoft.com/en-us/cpp/build/reference/manifestinput-specify-manifest-input?view=msvc-170)

When using MSYS Perl with native MSVC tools, set `MSYS2_ARG_CONV_EXCL=*` for the compile process so Perl passes `dumpbin` switches to MSVC as written.

The Windows developer host built and staged PostgreSQL 17.12 using this configuration. All three executables contained the UTF-8 declaration. The source build initialized a cluster at a Vietnamese path with spaces, accepted the corrected 71-table desktop baseline over authenticated loopback, and retained the same cluster and tables after restart without pgvector. See the [tool versions, hashes, and probe record](../../resources/manifests/postgresql-utf8-source-build-evidence.json).

Release work still requires a pinned toolchain and full native runtime inventory, dependency and license review, signing, and clean Windows 10 and 11 runs. The source build probe applied the baseline SQL directly. Full migration and application evidence from the disposable vendor build is recorded separately.
