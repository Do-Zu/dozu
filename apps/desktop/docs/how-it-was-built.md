# Techniques used in the Desktop App scaffold (issue #65, PR #98)

This document describes the **technical techniques** behind `apps/desktop`: what each one
is, why it was chosen, and how it works. Diagrams use Mermaid.

Overview of where each technique lives:

```mermaid
flowchart LR
    subgraph Main["Electron main process"]
        T1[1 Single instance + data dir]
        T2[2 Sidecar supervisor]
        T3[3 app:// protocol resolver]
        T4[4 Window hardening + IPC checks]
    end
    subgraph Bridge["Preload"]
        T5[5 Runtime config via additionalArguments]
    end
    subgraph Svc["Local Service (apps/api)"]
        T6[6 Launch token + CORS]
    end
    subgraph Build["Build / test"]
        T7[7 Staged static export]
        T8[8 Dependency injection + real-process tests]
        T9[9 Electron smoke test]
    end
    T1 --> T2 --> T6
    T3 --> T5 --> T6
    T4 --> T5
    T7 --> T3
    T8 --> T2
    T9 --> T2 & T3 & T4
```

---

## 1. Single instance and a per-user, Unicode-safe data directory

**Problem.** Two app instances would fight over one database and one Local Service port. A
Windows user name with non-ASCII characters (e.g. `C:\Users\Nguyễn`) breaks naive path handling.

**Technique.**

- `app.requestSingleInstanceLock()`: the second launch exits immediately and the first gets a
  `second-instance` event (it focuses its window).
- A **platform layer** (`platform/win32.ts`, `platform/posix.ts`) is the only place that knows
  OS paths. It returns an absolute `DOZU_DATA_DIR`; all other code receives it as a plain string
  (ADR 0004).
- Chromium's own `userData` is moved into `<dataDir>/electron`, so everything the app writes
  lives in one folder.
- Settings are written **atomically** (write temp file, then rename) so a crash cannot leave a
  half-written `settings.json`.

```mermaid
flowchart TD
    A[App starts] --> B{Got single-instance lock?}
    B -->|no| C[Exit 0 quickly]
    B -->|yes| D[Platform layer resolves absolute DOZU_DATA_DIR]
    D --> E[Set Electron userData = dataDir/electron]
    E --> F[Open log dataDir/logs/desktop.log]
    F --> G[Start sidecar with DOZU_DATA_DIR in env]
    H[Second launch] -.second-instance event.-> I[Focus existing window]
```

---

## 2. Sidecar supervisor (spec + launcher abstraction)

**Problem.** The Local Service must start, be proven ready, survive crashes, and die with the
app. Later sidecars may be Rust or Go binaries, not Node (ADR 0007).

**Technique.** Separate **what to run** from **how to run it**.

- `SidecarSpec`: name, entry, env, readiness URL.
- `Launcher`: `launch(ctx) → SidecarProcess { pid?, onExit, kill }`.
  - `utilityProcessLauncher` for the Node service (Electron `utilityProcess`).
  - `childProcessLauncher` for future native binaries (`child_process.spawn`).
- The supervisor knows only the interface, so adding a Rust sidecar means adding a spec, not
  changing supervision logic.

Key behaviours:

| Behaviour | How |
|---|---|
| Free port | `findFreePort()` binds port 0 and reads the assigned port. |
| Readiness | Polls `GET /health` with the launch token until 200 or timeout (`probeHttp`). |
| Stable address | Port and token are chosen **once** and reused on every restart, so the renderer's `apiBase` never goes stale. |
| Crash recovery | `recover()` relaunches on the same port/token, with a restart budget and backoff; exceeding it → `failed`. |
| Bounded stop | `waitForExit()` = `Promise.race([exited, sleep(stopTimeout)])`, so a process ignoring `kill()` cannot hang quit or restart. |
| Quit during start | `firstStart()` throws `SidecarStoppedError` instead of marking `failed`, so quitting never shows an error page. |
| Log capture | `pipeLines` splits stdout/stderr into lines (handles `\r\n`) and **flushes the last partial line on `end`**, so a final crash message is not lost. |

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> starting: start()
    starting --> ready: probe OK
    starting --> failed: launch error / probe timeout
    starting --> stopped: stop() during start
    ready --> restarting: process exited
    restarting --> ready: relaunch OK, same port + token
    restarting --> failed: budget exhausted
    ready --> stopped: stop()
    restarting --> stopped: stop()
    failed --> starting: Retry (error page)
```

```mermaid
sequenceDiagram
    participant Sup as Supervisor
    participant L as Launcher
    participant P as Sidecar process
    Sup->>Sup: pick port + token (once)
    Sup->>L: launch(ctx)
    L->>P: spawn
    loop until ready or timeout
        Sup->>P: GET /health + token
    end
    P-->>Sup: 200 → ready
    P--xSup: exit (crash)
    Sup->>Sup: backoff, check budget
    Sup->>L: launch(ctx) same port + token
```

---

## 3. Serving the static UI through a custom `app://dozu` protocol

**Problem.** The UI is a Next.js static export. `file://` has no routing, no CORS identity, and
cannot serve dynamic routes like `/en/documents/<id>`.

**Technique.** Register `app` as a **privileged scheme** and answer requests with a **pure
resolver function** (`createAppResolver`) that maps a URL to a file or response description.
Electron glue (`net.fetch(file://…)`) only executes the answer, so the logic is unit-testable.

Rules inside the resolver:

- **Locale redirect:** `/` → `/<stored locale>/…` from `LocaleStore`.
- **Placeholder shells:** dynamic routes are exported once with a `_` param
  (`generateStaticParams → [{id: '_'}]`). Any real id is served the `_` shell; a small
  `useParams` shim reads the real value from `location.pathname`. The same mapping covers RSC
  payload requests.
- **Traversal guard:** resolved path must stay under the `ui/` root, else 404.
- **CSP header:** built per run, including the runtime API origin in `connect-src`.
- **Byte ranges:** `net.fetch(file://)` ignores `Range` and returns 200 with no `Content-Range`,
  which breaks media and PDF seeking. `parseByteRange(header, size)` returns
  `{start,end} | 'unsatisfiable' | null`; the handler builds `206` (or `416`) itself.

```mermaid
flowchart TD
    Q[app://dozu/path] --> T{inside ui root?}
    T -->|no| X[404]
    T -->|yes| LOC{locale prefix?}
    LOC -->|no| RD[302 to stored locale]
    LOC -->|yes| F{file exists?}
    F -->|no| DYN{dynamic route?}
    DYN -->|no| X
    DYN -->|yes| SH[serve _ placeholder shell / RSC]
    F -->|yes| RG{Range header?}
    RG -->|valid| R206[206 + Content-Range]
    RG -->|out of range| R416[416]
    RG -->|none| R200[200]
    SH --> H[add CSP + accept-ranges]
    R206 --> H
    R200 --> H
```

---

## 4. Window hardening and IPC sender validation

**Technique.**

- `sandbox: true`, `contextIsolation: true`, no `nodeIntegration`.
- **Navigation allow-list** (`isAllowedNavigation`): allow only `app://dozu` (compare protocol +
  host, because `URL.origin` is opaque for custom schemes) and, in dev, the exact dev-server
  origin. `data:` is refused from pages.
- **Error page** is a `data:` URL with Retry and Quit buttons calling `dozu.retry()` /
  `dozu.quit()`. Those IPC handlers check `event.senderFrame.url.startsWith('data:text/html')`,
  so the normal UI cannot trigger quit or retry.
- Retry is **serialised** with a `retrying` flag, so double-clicks cannot start two supervisors.

```mermaid
flowchart LR
    subgraph Renderer
        UI[App UI app://dozu]
        ERR[Error page data:text/html]
    end
    UI -->|dozu:set-locale| H1[handler OK]
    UI -. dozu:quit / retry .-> H2{sender is error page?}
    ERR -->|dozu:quit / retry| H2
    H2 -->|yes| OK[run, retry guarded by flag]
    H2 -->|no| DROP[ignore]
```

---

## 5. Runtime configuration through the preload script

**Problem.** A static export bakes `NEXT_PUBLIC_*` values at build time, but the Local Service
port is only known at runtime.

**Technique.** The main process passes values with
`webPreferences.additionalArguments: ['--dozu-api-base=…', '--dozu-launch-token=…', …]`.
`preload.ts` reads them from `process.argv` and exposes a frozen object with `contextBridge`:

`window.dozu = { apiBase, launchToken, platform, setLocale, retry, quit }`

The web app calls `apiUrl('/api/…')` (from `src/lib/desktop-target.ts`), which prefers
`window.dozu.apiBase` and falls back to the build-time value, so one UI bundle works in both
web and desktop.

```mermaid
sequenceDiagram
    participant M as main
    participant Pre as preload
    participant UI as renderer
    M->>M: supervisor ready → port, token
    M->>Pre: additionalArguments --dozu-api-base --dozu-launch-token
    Pre->>Pre: parse process.argv
    Pre->>UI: contextBridge.exposeInMainWorld('dozu', {...})
    UI->>UI: apiUrl(path) = dozu.apiBase + path
```

---

## 6. Launch token and CORS for a local-only API

**Problem.** A service bound to `127.0.0.1` is still reachable by any local process or any web
page the user opens in a browser.

**Technique** (all gated by `DOZU_DESKTOP=1`, so the hosted API is unchanged):

- Binds to `127.0.0.1` only, on a random port.
- A random per-run **launch token**; `launchTokenGuard()` requires `x-dozu-launch-token` on
  `/health`.
- CORS allows the `app://dozu` origin, and the custom header is added to `allowedHeaders`
  (otherwise the browser preflight fails).
- Helmet's `Cross-Origin-Resource-Policy` is set to `cross-origin` so the `app://` page may read
  responses.

```mermaid
flowchart LR
    UI[app://dozu page] -->|OPTIONS preflight| C{origin allowed?<br/>header allowed?}
    C -->|yes| API[Local Service 127.0.0.1:port]
    UI -->|GET /health + token| G{token matches?}
    G -->|yes| OK[200]
    G -->|no| NO[401/403]
    Other[other local process / web page] -->|no token, other origin| NO
```

---

## 7. Staged static-export build (no permanent edits to `apps/web`)

**Problem.** Static export needs changes the hosted web app must not have (no middleware, no
server actions, `generateStaticParams`, unoptimised images).

**Technique.** `scripts/build-ui.cjs`:

1. Copy `apps/web` into a **staging directory**, excluding `.env*` (no secrets leak into the
   bundle) and `node_modules` (shared via a junction).
2. Apply patches in the copy: remove `middleware.ts`, drop `'use server'`, add placeholder
   `generateStaticParams`, swap `useParams` for the shim, drop pages that do not ship.
3. Run `next build` with `DOZU_TARGET=desktop`; the gated `next.config.js` switches on
   `output: 'export'`.
4. Move the result to `apps/desktop/ui`.

Turbo wiring: `build` depends on `^build` and declares `outputs: dist/**, ui/**`; `dev` depends
on `^build` and is persistent; `typecheck` has no outputs.

```mermaid
flowchart LR
    W[apps/web] -->|copy, skip .env* and node_modules| S[staging dir]
    S --> P[patch: middleware, use server, generateStaticParams, useParams shim]
    P --> B[next build with DOZU_TARGET=desktop]
    B --> U[apps/desktop/ui]
    U --> A[served by app:// resolver]
```

---

## 8. Testability: dependency injection and real-process tests

**Technique.**

- `SupervisorDeps` injects `sleep`, `probe`, `findFreePort` and the launcher, so unit tests run
  with fake timers/launchers and cover: crash restart, budget exhaustion, stop-during-start, and
  a sidecar that ignores `kill()`.
- A second suite (`supervisor-process.test.ts`) uses a **real child process**
  (`fixtures/sidecar.cjs`) to prove token passing, restart after a crash and stop on quit.
- Pure functions (`createAppResolver`, `parseByteRange`, `isAllowedNavigation`, `pipeLines`,
  `localServiceEnv`) have direct tests, including regressions for the review findings.

```mermaid
flowchart TD
    subgraph Unit["Fast unit tests (36)"]
        F1[fake launcher + fake sleep → supervisor logic]
        F2[pure functions → resolver, range, navigation, env, pipeLines]
    end
    subgraph Proc["Real process"]
        R1[fixtures/sidecar.cjs through childProcessLauncher]
    end
    Unit --> CI[vitest in turbo test]
    Proc --> CI
```

---

## 9. End-to-end smoke test against the real Electron app

**Problem.** Many defects only show up in real Electron (Node version, CORS preflight, Range
handling, `before-quit`).

**Technique.** `scripts/smoke.cjs` launches the packaged-style app with `src/smoke.ts` enabled,
in three scenarios, and checks results from inside the renderer and from outside the process:

| Scenario | What it proves |
|---|---|
| normal (12 checks) | UI loads, runtime API base, CORS preflight, token rejected without header, pdf worker served, `Range` → 206 with `Content-Range`, Unicode data dir, stored locale and redirect, crash → restart on same port, renderer still reaches API after restart |
| failure | Local Service cannot start → error page with Retry/Quit |
| hold | A second launch exits and the first receives `second-instance` |

After a real `app.quit()` (not `app.exit()`, which skips `before-quit`) the script asserts the
Local Service port is **closed**, proving the sidecar dies with the app.

```mermaid
flowchart TD
    S[smoke.cjs] --> L[spawn Electron with smoke mode]
    L --> N[normal: 12 renderer checks]
    L --> FA[failure: error page check]
    L --> HO[hold: second-instance check]
    N --> Q[app.quit]
    Q --> PC{port closed?}
    PC -->|yes| PASS[pass]
    PC -->|no| FAIL[fail: orphaned sidecar]
```

---

## 10. Small techniques worth knowing

| Technique | Detail |
|---|---|
| Electron version choice | Electron 39 (Node 22) so the Local Service can `require()` ESM-only packages such as nanoid 5. |
| `pnpm install --ignore-scripts` | Avoids the husky `prepare` script changing the shared `core.hooksPath`; Electron's binary is then fetched with `node_modules/electron/install.js`. |
| Lockfile conflicts | Take the base branch's `pnpm-lock.yaml`, then `pnpm install --lockfile-only` to re-add the workspace's own entries. |
| Escaping when patching files | Use `String.fromCharCode(92)` or a file write rather than nested string escapes, to avoid stray CR characters. |
| Line endings | Some repo files are CRLF; normalise before patching and restore afterwards. |

## 11. Known gaps

- Launch token is enforced on `/health` only.
- No packaging or code signing yet.
- Font download needs internet at build time.
- The 17-check page sweep was not re-run on Electron 39.
