# Windows desktop integration (#1, #28, #40, #51)

This branch combines the Windows Electron host, desktop API and PostgreSQL migrations, retained Next.js renderer, and FastAPI upload boundary. Build from this combined tree so all four components agree on runtime origins, the upload directory, and the owner session.

```mermaid
flowchart TD
  G[Integrated monorepo checkout] --> N[Build standalone desktop Next.js]
  G --> A[Compile and stage Express and its base schema]
  G --> E[Assemble FastAPI and the pinned CPU model]
  P[Source-built Windows PostgreSQL] --> S[Stage local runtimes]
  N --> S
  A --> Q[Initialize desktop queues in private PostgreSQL]
  Q --> S
  E --> S
  S --> H[Start Electron supervisor]
  H --> V[Verify owner session, uploads, embedding and restart]
  V --> I[Verify installer on clean Windows x64]
```

Build the desktop Next.js artifact with `NEXT_PUBLIC_DOZU_BUILD_PROFILE=desktop`. Supply the API and UI ports at launch. Stage the UTF-8 PostgreSQL build, a current FastAPI build from this branch, and the Express distribution with its `desktop-schema` directory as described in the [managed services plan](windows-managed-services.md).

## Verification and next steps

The frozen workspace install, Express production build, and desktop Next.js standalone build passed on the Windows development host. A smoke test started the standalone server and verified that runtime discovery returned the configured loopback origins with `Cache-Control: no-store` and rejected a mismatched Host. This run covered the standalone web process only. [#29](https://github.com/Do-Zu/dozu/issues/29) still tracks staged PostgreSQL acceptance in the integrated app.

The Electron 45.2.3 supervisor started PostgreSQL 17.12 from the development stage under a disposable data path with Vietnamese characters and spaces. Two starts verified an IPv4 loopback listener, UTF-8 server encoding, SCRAM rejection of an incorrect password, and the absence of the `vector` type. A UTF-8 row survived restart. The owned PostgreSQL process stopped cleanly after each run, leaving neither a PID file nor the temporary initialization password file.

The staged run caught a FastAPI path check that incorrectly validated each directory name as an immediate child of the drive root. After correcting the ancestor walk, the staged Python runtime accepted the nested model path and rejected an actual NTFS junction. The pinned CPU model completed a separate verified load and inference in 11.5 seconds on this host. Managed embedding readiness timed out in one run and passed on restart. Cold-start timing remains open.

The staged Express process attempted Redis connections against loopback and reported repeated connection errors. It also queried the optional LLM configuration before the migrations ran. Desktop LLM clients now defer this lookup until an LLM request. The development stage links the API's dependencies to the workspace and preserves Next.js dependency resolution with junctions inside the stage. The release installer requires independent, relocatable artifacts.

The desktop build disables Next.js middleware URL normalization so locale rewrites can keep the supervisor's `127.0.0.1` origin. The rebuilt standalone server returned HTML for `/en/home` and `/vi/home`, and `/home` redirected to the same origin. [Next.js middleware flags](https://nextjs.org/docs/14/app/building-your-application/routing/middleware#advanced-middleware-flags)

The home media recorder is loaded only in the browser because its recording dependency starts a Web Worker at import time. A final supervised development run passed all four readiness probes, verified four database migration entries, rendered both home locales, completed owner bootstrap, rejected a request without the owner cookie, and round-tripped a local upload with identical bytes and one PostgreSQL record. The run then stopped the owned database and cleared its PID file. PDF ingestion through the full UI, a Redis-free queue, and the clean installer still require verification.

1. Under [#51](https://github.com/Do-Zu/dozu/issues/51), make queue initialization explicit. Apply the desktop queue schema to the private PostgreSQL database before starting workers. Cover enqueue, completion, retry, restart, and shutdown against that database. Keep the website queue on its current Redis configuration.
2. Under [#30](https://github.com/Do-Zu/dozu/issues/30), route remaining desktop Redis consumers to local adapters. Verify desktop boot and study flows with Redis unavailable. Check website startup separately with its current Redis configuration.
3. Launch the integrated desktop build against a fresh private data root on a Windows account with a Unicode profile path. Verify automatic owner creation, an upload followed by authenticated readback, local PDF embedding, and data persistence after restart.
4. Bundle the signed Microsoft `vc_redist.x64.exe` in the Windows x64 installer. Pin the bundled file version and SHA-256 in the runtime manifest, and set the minimum supported installed version from the native build toolset. Skip prerequisite installation when a compatible version is already installed. Request elevation for prerequisite installation if Windows requires it. Handle installation failure and a required restart before opening DoZu. The DoZu uninstaller offers Keep/Delete for app data and leaves the shared Microsoft runtime installed. Verify these paths on clean Windows x64. [Microsoft deployment guidance](https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files)
