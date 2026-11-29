# Windows Electron host (#12)

The desktop workspace opens the existing Next.js renderer in a sandboxed Electron window. Development launch uses the staged Windows x64 Electron 45.2.3 candidate from #38. The installed application will carry the reviewed Electron runtime.

```mermaid
flowchart TD
  S[Supervisor provisions storage and starts services] --> H[Electron main]
  H --> D[Set Electron userData and sessionData]
  D --> V[Verify local API health and UI endpoint metadata]
  V --> T[Exchange the launch capability for an owner cookie]
  T --> C[Set HttpOnly cookie in Electron session]
  C --> W[Open sandboxed study window on the local UI]
```

From the monorepo root, the development entry is `pnpm --filter @dozu/desktop start`. It expects:

| Setting | Value |
| --- | --- |
| `DOZU_ELECTRON_EXECUTABLE` | Absolute path to the staged Windows x64 `electron.exe`. |
| `DOZU_DATA_DIR` | Provisioned current-user `%LOCALAPPDATA%\Do-Zu\Dozu` directory. |
| `DOZU_DESKTOP_UI_ORIGIN` | Running desktop Next.js origin at `http://127.0.0.1:<port>`. |
| `DOZU_DESKTOP_API_ORIGIN` | Running Express origin on a different loopback port. |
| `DOZU_DESKTOP_BOOTSTRAP_TOKEN` | Fresh 32-byte base64url capability also supplied to Express by the supervisor. |

The host can use prestarted services during development or launch them through the [development supervisor](windows-managed-services.md). It compares the UI discovery response with the configured origins before exchanging the capability with Express. Main process code installs the cookie and opens the personal study home. Navigation of the main frame stays on the exact UI origin, new windows are denied, and the renderer has no Node integration or permission grants. [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security/)

The supervisor still needs to resolve the Windows known folder, verify ACL and reparse boundaries, prove it owns the service processes and ports before handing them to the host, and manage their shutdown. This host uses the supplied development data root and checks it against Local AppData. Native runtime, external link handling, session renewal, and packaged UI and lifecycle acceptance remain open.
