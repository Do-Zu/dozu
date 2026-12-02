# Windows x64 NSIS setup (#23)

Build the Windows setup from the assembled Dozu payload. Setup uses the machine's Program Files directory for the application and leaves each user's Local AppData separate. It checks both Windows registry views for the compatible x64 Visual C++ runtime. When needed, it runs the bundled Microsoft redistributable and records any required restart before finishing.

```mermaid
flowchart TD
  P[Verify assembled Dozu inventory] --> A[Compress inventoried runtime files into one 7z archive]
  A --> N[Compile offline NSIS setup with the pinned extractor and VC++ package]
  N --> C[Check architecture, install path, and available disk space]
  C --> V{Compatible x64 VC++ runtime exists}
  V -->|Yes| E[Extract the complete local application]
  V -->|Missing or older| I[Run bundled Microsoft x64 installer]
  I --> O{Prerequisite result}
  O -->|Compatible runtime registered| E
  O -->|Restart required| B[Mark setup as requiring restart]
  B --> E
  O -->|Failure| F[Stop before installing Dozu]
  E --> U[Register the uninstaller and Start Menu shortcut]
  U --> K[Choose whether to keep or delete local data during uninstall]
  K --> R[Remove owned application files]
```

Use the Windows x64 7-Zip 26.06 Extra release and keep `License.txt` in the package root next to the `x64` folder. The builder checks the standalone extractor and license by SHA-256. Use the official NSIS 3.12 compiler ZIP with SHA-256 `56581f90db321581c5381193d796fffcf2d24b2f8fed2160a6c6a3baa67f2c4f`. The builder also verifies the Microsoft x64 `14.52.37029.0` package and the full [distribution inventory](windows-desktop-distribution.md). [NSIS release files](https://sourceforge.net/projects/nsis/files/NSIS%203/3.12/), [NSIS build archive checksum](https://raw.githubusercontent.com/macports/macports-ports/master/devel/nsis/Portfile), [7-Zip releases](https://www.7-zip.org/download.html), [Microsoft runtime deployment](https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files)

```powershell
node tooling/build-windows-installer.cjs $makensis $windowsX64Extractor $distribution $vcRedist $newOutputDirectory
```

The packaged version comes from the desktop app manifest. Version `0.1.0` is the first development candidate with encrypted provider storage. The older `0.0.0` setup is a downgrade after this candidate is installed. The builder names its executable `Dozu-0.1.0-windows-x64-unsigned.exe` to distinguish a development artifact from a signed release.

Setup requires elevation for Program Files and the shared runtime. The default target is `Dozu` under 64-bit Program Files. The preflight checks the payload-derived path limit, 10 GB on the installation volume, and room on the temporary volume for the compressed archive. Setup leaves application launch to the user so the app starts under their normal Windows account. The uninstaller validates the registered installation and its directories, removes files listed in the verified payload, and removes its shortcut and registration. User data is kept by default. Interactive uninstall offers the [confirmed local data deletion choice](windows-desktop-uninstall-data.md).

The selected prerequisite strategy is Microsoft’s centrally serviced x64 VC++ redistributable installer. Setup bundles `vc_redist.x64.exe` for offline installation, runs it elevated only when the compatible runtime is missing or older than the minimum, and records a required restart. This keeps runtime servicing with Microsoft and avoids application-local CRT copies.

## Developer verification

Directly adding all unpacked files exceeded the NSIS compiler's memory-mapped data block. The build now compresses them before invoking NSIS. A workspace-only fixture passed silent install and uninstall using the same NSIS logic with an isolated registry key, a fake redistributable, and a short test path. It extracted the expected file, created and removed the shortcut and registration, and preserved a neighboring file.

The complete unsigned `Dozu-0.0.0-windows-x64.exe` with upgrade and uninstall support is 739,097,439 bytes. Extraction without executing setup matched the original inventory and SHA-256 of all 63,884 payload files, the pinned extractor, and the Microsoft redistributable. The extracted upgrade helper matched the source. The setup SHA-256 is `212d5fe4620ffdc850a48aa41800e64a1e02ae393967cf9627a235861ff91c4f`.

The `Dozu-0.1.0-windows-x64-unsigned.exe` development setup is 739,118,050 bytes and has Windows file version `0.1.0.0`. The rebuilt distribution, including its inventory, is 2,149,381,323 bytes. Archive extraction verified all 63,886 payload files and the embedded upgrade helper, extractor, and Microsoft prerequisite. The setup SHA-256 is `8519e4e8182c34ee624dce6c44b82dd80e38a859902a32444c663b14e2bda26e`.

The development rebuild from `da1ab54` includes [workspace startup during model warmup](windows-desktop-startup.md). Its Windows file version is `0.1.0.0` and Authenticode status is `NotSigned`. The setup is 739,104,497 bytes. The extracted distribution, including its inventory, is 2,149,383,382 bytes. The setup SHA-256 is `c8b3a6d300a77933342a9bb78ab40429221d207382d8c3daffb97b8cbb38d826`.

The archive check verified all 63,886 inventoried files by path, size, and SHA-256. It also verified the embedded upgrade helper against source and the Microsoft prerequisite and extractor against their pinned hashes. For this check, use an NSIS-capable reader for the outer setup and the verified 7-Zip 26.06 extractor for the inner archive. Enumerate the temporary extraction with extended-length Windows paths so the directory prefix cannot hide deeply nested dependencies.

The subsequent unsigned setup built from `8f2aefa` includes earlier frontend startup. It is 739,104,452 bytes with SHA-256 `71df6081fab4f006e302016370201ef167f8028b2d86f254438ea8cc80808078`. The same extraction check verified all 63,886 inventoried files and the bundled prerequisite, extractor, and upgrade helper. Clean Windows installation, upgrade, uninstall, and signing remain open.

The unsigned setup built with desktop web code through `2e5837f` includes the [personal navigation and route boundaries](desktop-navigation-scope.md). It is 739,135,349 bytes with SHA-256 `8d57fbe9569221d6523f006f66e6168a7d273b6a0e392201f7eb12e98607c9b7`. Extraction verified all 63,886 inventoried files and the pinned prerequisite, extractor, and upgrade helper. It remains a development installer pending clean Windows lifecycle testing and signing.

The unsigned setup rebuilt from `a41f2ac` includes the packaged media import and recording changes. `Dozu-0.1.0-windows-x64-unsigned.exe` is 739,102,235 bytes with SHA-256 `705c2c519a4fda85cd9eb59db3375c75cce8b4ef3dd8fdeaf80c4b542cce56b1`. Extraction verified all 63,886 inventoried files by path, size, and SHA-256, as well as the embedded VC++ installer, 7-Zip extractor, and upgrade helper. This verifies archive integrity only; clean Windows installation, upgrade, uninstall, prerequisite restart behavior, and signing remain open.

The host had an older system VC++ runtime, so testing used archive extraction for the full setup and an isolated fixture for install and uninstall. The [Windows upgrade plan](windows-desktop-upgrade.md) records the staged replacement flow and its two-version fixture. Signing, clean-machine prerequisite and restart scenarios, and upgrade testing with a real workspace remain open.

## Clean Windows prerequisite matrix

Run the setup with networking disabled on supported Windows 10 and 11 x64 test images. Snapshot the image before changing the shared runtime. Record the initial and final x64 runtime versions, setup result, reboot behavior, and first launch result.

| Starting state | Expected outcome |
| --- | --- |
| Runtime missing or below the setup minimum | Elevated setup installs the bundled runtime and the app opens after any required reboot. |
| Runtime at or above the setup minimum | Setup skips prerequisite installation and the app opens. |
| Elevation declined or prerequisite installer fails | Setup stops before changing Dozu's installed files. |
| Prerequisite installer requires restart | Setup signals the restart. Dozu launches successfully after restart. |
| Installed runtime and Dozu | Both uninstall data choices leave the shared runtime registered. |
