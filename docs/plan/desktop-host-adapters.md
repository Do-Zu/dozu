# Desktop host adapters for the retained Next.js UI (#12)

Status: architecture plan only. No `apps/desktop` package, Electron shell, preload bridge, or installer has been implemented in this worktree.

## Goal and boundaries

Provide a Windows-first Electron host for the retained personal study UI. Preserve its existing routes, locales, navigation, and features, with the explicit desktop-only exclusions for sign-in, payment, and classroom flows. Keep `apps/web` and its hosted website deployment unchanged, including those website routes. Desktop uses the same frontend source and existing API contracts, with the frontend configured to call the runtime-discovered local Express API. See the [product and data boundary in the project Wiki](https://github.com/Do-Zu/dozu/wiki/Desktop-Architecture-and-Roadmap#product-and-data-boundary).

The desktop host does not become a second application backend. The main process owns the window and narrow native capabilities. The service supervisor in #28 owns PostgreSQL, Express, FastAPI, and the local Next.js server lifecycle. Desktop automatically creates one local owner profile and opens directly into the app; there is no account login or payment flow. The desktop UI and an optional local browser client use that same local API. Website requests continue through the website runtime and its current providers.

## Recommended stack

- Electron + TypeScript for the Windows desktop shell and native lifecycle boundary.
- Existing Next.js App Router UI served locally from the packaged standalone output, preserving server-rendered and dynamic routes that a static export could lose.
- A narrow typed preload API for native operations. Keep Node integration disabled in the renderer; enable context isolation and renderer sandboxing.
- Existing Express service and FastAPI embedding service as supervised local child processes, with PostgreSQL using the accepted per-user data-root contract. Do not load backend native modules into Electron's Node ABI without a separate native compatibility proof.
- Existing pnpm/Turborepo workspace; add `apps/desktop` only when prerequisites are ready. Keep the website package/build/deployment path independent.

Electron 45.2.3 is the current Windows x64 acquisition candidate in the architecture-proof manifest, not a release pin. Recheck the supported Electron line, security fixes, package provenance, native dependencies, and the final Windows installer when packaging begins.

## Runtime flow

```mermaid
flowchart TD
  U[User launches Windows app] --> E[Electron main process]
  E -->|resolve Local AppData through #34 contract| D[Owned desktop data root]
  E -->|request service endpoints and health from #28 supervisor| S[Local service supervisor]
  S --> PG[Per-user PostgreSQL]
  S --> API[Local Express API]
  API -->|first run: create owner and local entitlement| O[Local owner profile]
  O --> API
  S --> EMB[Local FastAPI embedding service]
  S --> NEXT[Packaged Next.js standalone server]
  E -->|validate local UI origin before navigation| W[Sandboxed BrowserWindow]
  W -->|existing pages and routes| NEXT
  W -->|typed calls only| P[Narrow preload bridge]
  P --> E
  NEXT -->|runtime-discovered API origin from #11| API
  API --> PG
  API --> EMB
  API -->|only features that need internet| X[Approved third-party APIs]
  B[Existing hosted website] --> WEB[Existing Next.js website runtime]
  WEB -->|website runtime profile| WA[Existing Express and website providers]
```

The Electron host must not open an arbitrary remote site in the privileged application window. External links open in the system browser after parsing and allow-listing their protocol. Desktop has no account OAuth return route, checkout callback, or classroom participant callback; those flows are excluded from this personal desktop scope.

## Prerequisites and issue graph

- #11 must route every frontend API call through the runtime-discovered local API origin. A fixed port, hosted default URL, or renderer-visible local service secret is not acceptable for desktop.
- #34 must define the canonical data root and application-owned paths. The host sets Electron `userData` and `sessionData` under that root before `app` readiness. Electron's Windows `appData` default is `%APPDATA%`, so do not use it as the mutable data root for this Local AppData design.
- #40 must supply the first-run local owner/session and default feature entitlement without weakening the website's authentication. The desktop starts directly in the study UI; no account login is shown.
- #28 provides supervised local UI/API/database/embedding readiness and shutdown. #12 defines the host adapter boundary but does not duplicate service spawning, port allocation, credentials, or restart policy.
- #43 classroom flows, #41 payment flows, and external account login are excluded from this desktop app by the 2026-11-28 personal-app decision. Gate these flows in the desktop runtime and API, not only in navigation. The website remains unchanged.
- #4 is closed/completed for a 21-check Windows disposable-candidate checkpoint. That result does not certify the full application stack; the remaining runtime and release evidence stays with its downstream issues. It is not a prerequisite for designing the narrow host bridge.

On 2026-11-29, the #12 issue description was updated with the Local AppData, `userData`/`sessionData`, storage visibility, and downstream packaging boundaries. Its #4 dependency link is satisfied because #4 is closed; #12's active implementation inputs are #11 and #34. Package-level Windows proof remains assigned to #22/#23 and is not implied by #4's closure.

## Security and data rules

- `BrowserWindow`: `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, `webSecurity: true`; use a restrictive Content Security Policy.
- Accept only the exact locally supervised UI origin for renderer navigation, redirects, and newly created windows. Validate sender frame/origin for every IPC request.
- Expose specific methods (for example, open a user-selected file, save an export, request a notification, or open an approved external URL). Never expose raw `ipcRenderer`, `shell`, filesystem APIs, arbitrary paths, or service credentials to the page.
- Keep the main process limited to native host functions. External API credentials must be user-provided or obtained through a provider's approved public-client flow and stored in an OS credential facility; never embed publisher secrets in the installer.
- The renderer must continue to work in a normal browser. Native capabilities should be optional and have deliberate browser behavior.
- The existing website path, authentication, route behavior, and R2 provider must not be changed by packaging the desktop host.

## Implementation sequence

1. Complete #11 and #34 and define the #40 local-owner bootstrap contract. The closed #4 relationship in #12 is satisfied and retained for traceability.
2. Create `apps/desktop` as a private pnpm workspace package with a reviewed, exact Electron version and a Windows development entry point. Keep signing/installer work out of this first host slice.
3. Implement main-process startup contracts for data-root setup and the #28 supervisor interface, then wait for a verified ready UI origin. Do not guess localhost ports. The local backend creates one owner and grants built-in desktop features without a login prompt or subscription gate.
4. Create the `BrowserWindow` with the security settings above. Restrict navigation, window creation, permissions, and external protocol handling to explicit rules.
5. Add a typed preload bridge only for capabilities required by retained UI features. Validate inputs in both preload and main, and test that ordinary browser rendering remains functional.
6. Add feature-specific error reporting for denied OS permissions and unavailable optional provider credentials. Keep external-service failures distinct from local backend failures.
7. Prove retained study-route/locale coverage, local API communication, automatic local-owner reuse, external-link behavior, window/session isolation, process shutdown handoff, and unchanged website build/deployment. Verify desktop has no login, payment, or classroom flows.
8. Hand off all packaged runtime, installer, code-signing, data upgrade, and uninstall acceptance to their owning issues (#23, #28, #33, #36, and #45). Full-app backup/restore is deferred beyond v1.

## Acceptance evidence

- A packaged Windows x64 build opens the retained Next.js study UI from a verified loopback origin and every in-scope route/locale remains reachable; desktop login, payment, and classroom APIs are not exposed as working features.
- First launch creates one local owner and starts the study UI directly; local feature entitlement persists across restart without a subscription check.
- The desktop UI calls the same local API instance that a local browser can use; the hosted website still uses its existing runtime.
- Renderer configuration confirms Node integration is disabled, context isolation and sandboxing are enabled, and no service token or absolute data path reaches page JavaScript.
- Unsafe navigation, window opens, IPC senders, and external protocols are rejected; approved external links use the system browser.
- The host stops cleanly through the #28 supervisor contract and reports startup, permission, and provider errors in the existing UI patterns.
- Native Windows, installer, and clean-machine evidence is recorded separately from development-host smoke checks; no cross-build is counted as native validation.

## Open provider constraint

Retained internet features such as YouTube retrieval, configured AI APIs, and email delivery for an included workflow may require user-owned credentials or a real external API. The desktop package must not contain shared publisher secrets. Account sign-in, payment, and classroom flows are excluded from desktop by the latest product decision; the website keeps its existing behavior. If a retained provider feature cannot be safely called from the local backend, record its specific limitation rather than silently simulating success.

## Reference material

- [Electron security recommendations](https://www.electronjs.org/docs/latest/tutorial/security/)
- [Electron `app.getPath()`](https://www.electronjs.org/docs/latest/api/app/#appgetpathname)
- [Electron process model](https://www.electronjs.org/docs/latest/tutorial/process-model/)
