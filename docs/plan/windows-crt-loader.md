# Windows CRT and OpenMP loader verification (#38)

Windows x64 setup will use the pinned Microsoft Visual C++ Redistributable. The [candidate import map](../../resources/manifests/windows-crt-import-map.json) records the normal and delay imports in the current PE inventory and lists matching basenames present in the same candidate component.

PostgreSQL imports `msvcp140.dll`, `vcruntime140.dll`, and `vcruntime140_1.dll`. The embedding candidate also imports Microsoft OpenMP (`vcomp140.dll`), Intel OpenMP (`libiomp5md.dll`), and a renamed NumPy wheel DLL. The embedding inventory includes matching files in wheel or Python directories. A matching basename leaves the actual DLL selected by the Windows loader unverified. Windows 10 and later provide the Universal CRT as an OS component. [Microsoft DLL redistribution guidance](https://learn.microsoft.com/en-us/cpp/windows/determining-which-dlls-to-redistribute?view=msvc-170)

```mermaid
flowchart TD
  A[Stage the production Windows x64 payload] --> B[Inventory its normal and delay imports]
  B --> C[Assign each runtime DLL to its distribution source]
  C --> D[Verify package versions and redistribution terms]
  D --> E[Run the NSIS install on clean Windows 10 and 11]
  E --> F[Trace actual loaded DLL paths and hashes]
  F --> G[Record evidence for issues 38 and 23]
```

1. Repeat the import inventory on the full staged installer payload, including production Node add-ons, the selected Python wheels, and retained browser, media, and conversion tools. Account for modules loaded dynamically by exercising the relevant workflows.
2. Resolve each Microsoft v14 runtime import against the exact central package and Windows version. Record the applicable REDIST entry. For wheel DLLs, record their source archive, license, load location, and hash.
3. Use clean Windows 10 22H2 and Windows 11 x64 systems to verify the loaded DLL paths and hashes for PostgreSQL, Express, Next.js, Electron, embedding, and the retained native workflows. Include the installer scenario with a compatible newer runtime already installed.

From the repository root, point the scanner at the unpacked installer payload:

```powershell
python planning/runtime-manifests/inspect_windows.py --staged-root 'C:\path\to\unpacked-payload'
```

The command prints JSON with relative paths, SHA-256 hashes, machine types, and normal and delay imports for recognized Windows binary extensions. It reports non-x64 binaries, rejects links and Windows reparse points, and fails on an empty inventory or an unreadable binary. Attach its output to the runtime evidence and account separately for unusual binary extensions or dynamically loaded modules.

The current record is a static map of developer-host candidates. Production staging, redistribution eligibility, NSIS integration, and clean Windows loader traces remain open.
