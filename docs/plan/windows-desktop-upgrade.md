# Windows desktop upgrade (#23)

NSIS upgrades replace the Dozu program files in Program Files. The per-user workspace under Local AppData remains separate. Local database migrations run when the upgraded app starts through its normal supervisor.

```mermaid
flowchart TD
  S[Run setup and check for another setup or uninstall] --> V[Check installed version and recover recognized temporary directories]
  V --> E[Extract the new payload into Dozu.new]
  E -->|Extraction fails| K[Keep the current installation]
  E -->|Payload is ready| C[Require Dozu to be closed]
  C --> B[Move current program files to Dozu.old]
  B --> P{Promote Dozu.new}
  P -->|Promotion fails| R[Restore the previous program directory]
  P -->|Promotion succeeds| D[Remove previous program files and update registration]
```

Setup supports a newer version or a repair of the same version. It refuses downgrades. The build reserves four characters in the install path budget for the staging and previous-directory suffixes. The current payload allows a 59-character install root. Setup needs space for both the current payload and its replacement during the swap. It checks for 10 GB of additional free space on the installation volume and separately checks temporary space for the archive. [Windows directory moves](https://learn.microsoft.com/en-us/dotnet/api/system.io.directory.move)

An interruption after moving the current directory aside can be recovered by running setup again. Setup restores a recognized previous directory if the active directory is missing. If the new directory was already promoted, setup retries cleanup of the old program files. Unrecognized or redirected locations require inspection. Close Dozu before running setup or uninstall. The setup mutex serializes those two installer actions. [Windows named mutex](https://learn.microsoft.com/en-us/windows/win32/api/synchapi/nf-synchapi-createmutexw)

## Windows developer verification

The PowerShell fixture passed a corrupt archive, recovery from an interrupted rename, a locked installation, preservation of unrecognized staging contents, downgrade refusal, and replacement of a retired app file. A separate NSIS fixture upgraded from 1.0.0 to 1.1.0, updated its isolated Windows registration, and passed Keep-data uninstall. The local-data sentinel outside the installation was preserved byte for byte. These fixtures used synthetic payloads. A clean Windows upgrade with a real PostgreSQL workspace and release-to-release migration testing remain open.
