# Windows v1 release scope

Windows 10 22H2 and Windows 11 x64 are the first desktop targets. The macOS and Linux work stays on the roadmap for later releases. Test the Windows targets against the [support contract](../../planning/platform-support.md).

The Windows app packages Electron, Next.js, Express, PostgreSQL, and FastAPI with the pinned CPU embedding model. Both product profiles use the same application source. Desktop uses a local owner profile, database and uploads. It keeps the personal study features and applicable owner tools. YouTube and configured generation providers can use the internet. The website keeps its existing deployment profile.

```mermaid
flowchart TD
  M[Shared web, API and embedding sources] --> W[Website deployment profile]
  M --> B[Build Windows x64 desktop payload]
  B --> P[Package with NSIS and bundled VC++ prerequisite]
  P --> H[Verify installer payload and prerequisite hashes]
  H --> Q[Verify lifecycle and performance on clean Windows]
  Q --> S[Sign and verify downloaded installer]
```

Use [issue #23](https://github.com/Do-Zu/dozu/issues/23) for packaging, [issue #28](https://github.com/Do-Zu/dozu/issues/28) for the managed runtime and startup, and [issue #24](https://github.com/Do-Zu/dozu/issues/24) for release signing. The [installer plan](windows-desktop-nsis.md) records clean prerequisite cases. The [startup plan](windows-desktop-startup.md) records developer evidence and distinguishes study-window timing from full model readiness.
