# Windows x64 NSIS setup (#23)

Build the Windows setup from the assembled Dozu payload. Setup uses the machine's Program Files directory for the application and leaves each user's Local AppData separate. It checks both Windows registry views for the compatible x64 Visual C++ runtime. When needed, it runs the bundled Microsoft redistributable and records any required restart before finishing.

```mermaid
flowchart TD
  P[Verify assembled Dozu inventory] --> A[Compress inventoried runtime files into one 7z archive]
  A --> N[Compile offline NSIS setup with the pinned extractor and VC++ package]
  N --> C[Check architecture, install path, and available disk space]
  C --> V{Compatible x64 VC++ runtime exists}
  V -->|Yes| E[Extract the complete local application]
  V -->|Install or update prerequisite| E
  E --> U[Register the uninstaller and Start Menu shortcut]
  U --> K[Choose whether to keep or delete local data during uninstall]
  K --> R[Remove owned application files]
```

Use the Windows x64 7-Zip 26.06 Extra release and keep `License.txt` in the package root next to the `x64` folder. The builder checks the standalone extractor and license by SHA-256. Use the official NSIS 3.12 compiler ZIP with SHA-256 `56581f90db321581c5381193d796fffcf2d24b2f8fed2160a6c6a3baa67f2c4f`. The builder also verifies the Microsoft x64 `14.52.37029.0` package and the full [distribution inventory](windows-desktop-distribution.md). [NSIS release files](https://sourceforge.net/projects/nsis/files/NSIS%203/3.12/), [NSIS build archive checksum](https://raw.githubusercontent.com/macports/macports-ports/master/devel/nsis/Portfile), [7-Zip releases](https://www.7-zip.org/download.html), [Microsoft runtime deployment](https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files)

```powershell
node tooling/build-windows-installer.cjs $makensis $windowsX64Extractor $distribution $vcRedist $newOutputDirectory
```

Setup requires elevation for Program Files and the shared runtime. The default target is `Dozu` under 64-bit Program Files. The preflight checks the payload-derived path limit, 10 GB on the installation volume, and room on the temporary volume for the compressed archive. Setup leaves application launch to the user so the app starts under their normal Windows account. The uninstaller validates the registered installation and its directories, removes files listed in the verified payload, and removes its shortcut and registration. User data is kept by default. Interactive uninstall offers the [confirmed local data deletion choice](windows-desktop-uninstall-data.md).

## Developer verification

Directly adding all unpacked files exceeded the NSIS compiler's memory-mapped data block. The build now compresses them before invoking NSIS. A workspace-only fixture passed silent install and uninstall using the same NSIS logic with an isolated registry key, a fake redistributable, and a short test path. It extracted the expected file, created and removed the shortcut and registration, and preserved a neighboring file.

The complete unsigned `Dozu-0.0.0-windows-x64.exe` with the uninstall choice is 739,095,265 bytes. Extraction without executing setup matched the original inventory and SHA-256 of all 63,884 payload files, the pinned extractor, and the Microsoft redistributable. The setup SHA-256 is `5156549e7ba4e3401969e5bf8de619afe1ff9f068ef961d62ff52348ab885cb5`.

The host had an older system VC++ runtime, so testing used archive extraction for the full setup and the isolated fixture for install and uninstall. Signing, a clean Windows setup with prerequisite and restart scenarios, and upgrades remain open.
