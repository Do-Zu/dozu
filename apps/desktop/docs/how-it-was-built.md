# How the Desktop App scaffold was built (issue #65, PR #98)

This document explains how the task "Scaffold the Electron Desktop App and supervise the
Local Service" was carried out: the working method, the resulting design, and how it was
verified. Diagrams use Mermaid (rendered by GitHub and most Markdown viewers).

## 1. The task in one paragraph

Create a new `apps/desktop` workspace: an Electron shell for Windows that serves the static
UI export over `app://dozu`, starts the Local Service (the Node API) as a supervised sidecar,
and stays local-only and accountless. Acceptance criteria: single-instance lock, an absolute
Unicode-safe per-user `DOZU_DATA_DIR`, restart-or-clear-error when the Local Service fails,
Windows-specific code isolated in a platform layer (ADR 0004), a sidecar supervisor that can
later host Rust/Go sidecars (ADR 0007), and integration with the turbo dev/build pipelines.
Items folded in from #64: runtime API base through the preload script, CORS for
`app://dozu`, stored locale, local pdf worker, and `ImportPanel` reaching the Local Service.

## 2. Working method

```mermaid
flowchart TD
    A[Read brief, GLOSSARY.md, ADR 0001-0009, planning/desktop] --> B[Design: spec + launcher abstraction]
    B --> C[Scaffold apps/desktop + workspace wiring]
    C --> D[Supervisor + Local Service launch]
    D --> E[app:// protocol + window + preload]
    E --> F[API + web changes behind DOZU_TARGET / DOZU_DESKTOP]
    F --> G[Unit tests]
    G --> H[Real-Electron smoke test]
    H -->|fails| I[Fix root cause]
    I --> G
    H -->|passes| J[Commit + open PR #98]
    J --> K[One review round: 6 findings]
    K --> L[Fix each finding, one commit per fix]
    L --> M[Merge dev, resolve lockfile conflict]
```

Principles followed:

- **Verify with real runs, not only unit tests.** Several bugs (Node version in Electron,
  CORS preflight, Range handling, `app.exit()` skipping `before-quit`) were only visible in
  the real Electron smoke test.
- **Keep changes to existing apps gated.** `apps/web` changes sit behind `DOZU_TARGET=desktop`,
  `apps/api` changes behind `DOZU_DESKTOP=1`, so the existing web/server builds are unchanged.
- **Pure logic is separated from Electron APIs** (protocol resolver, navigation check, supervisor
  with injected deps) so it can be unit tested without launching Electron.
- **One commit per logical step** (rule given by the user), so history shows the purpose of each change.

## 3. Resulting architecture

```mermaid
flowchart LR
    subgraph Electron["Electron main process (apps/desktop)"]
        M[main.ts]
        P[platform layer<br/>win32 / posix]
        S[SidecarSupervisor]
        R[app:// resolver]
        L[LocaleStore]
    end
    subgraph Renderer["Renderer (sandboxed, contextIsolation)"]
        UI[Static Next export]
        PL[preload: window.dozu]
    end
    subgraph Sidecar["Local Service sidecar"]
        API[apps/api on 127.0.0.1:port]
    end
    D[(DOZU_DATA_DIR<br/>settings.json, logs, electron/)]

    M --> P --> D
    M --> S -->|utilityProcess| API
    M --> R -->|file://ui| UI
    UI --- PL
    PL -->|apiBase, launchToken| UI
    UI -->|fetch + x-dozu-launch-token| API
    L --> D
    M --> L
    API --> D
```

Key design points:

| Area | Decision |
|---|---|
| Supervisor | Takes a `SidecarSpec` and a `Launcher`. `utilityProcessLauncher` runs the Node Local Service; `childProcessLauncher` is ready for future native Rust/Go sidecars (ADR 0007). |
| Port and token | Chosen once and reused on restart, so the renderer's API address stays valid after a crash. |
| Platform layer | Data-dir resolution is the only OS-specific part; Chromium `userData` is moved into `<dataDir>/electron`. |
| Protocol | `app://dozu` is a privileged scheme. A pure resolver handles locale redirect, `_` placeholder route shells, RSC payloads, 404, traversal guard, CSP, and byte ranges. |
| Security | Sandbox + contextIsolation, navigation allow-list, launch token on `/health`, CORS limited to `app://dozu`, IPC `quit`/`retry` accepted only from the error page. |
| Web build | `build-ui.cjs` stages a copy of `apps/web` (without `.env*`), patches it for static export, builds with `DOZU_TARGET=desktop`, and outputs `apps/desktop/ui`. |

## 4. Supervisor state machine

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> starting: start()
    starting --> ready: readiness probe OK
    starting --> failed: start error / probe timeout
    starting --> stopped: stop() during start
    ready --> restarting: process exited
    restarting --> ready: relaunch OK (same port + token)
    restarting --> failed: restart budget exhausted
    ready --> stopped: stop()
    restarting --> stopped: stop()
    failed --> starting: retry from error page
    stopped --> [*]
```

Restarts use a budget with backoff. `stop()` waits for exit but is bounded, so a process that
ignores `kill()` cannot hang quit.

## 5. Startup sequence

```mermaid
sequenceDiagram
    participant U as User
    participant M as main.ts
    participant P as Platform layer
    participant S as Supervisor
    participant A as Local Service
    participant W as Window

    U->>M: launch app
    M->>M: request single-instance lock
    M->>P: resolve DOZU_DATA_DIR (absolute, Unicode-safe)
    M->>M: set userData, open log file
    M->>W: show "starting" page
    M->>S: start(localServiceSpec)
    S->>A: launch with PORT, token, DOZU_DESKTOP=1
    loop until ready
        S->>A: GET /health (x-dozu-launch-token)
    end
    A-->>S: 200
    S-->>M: SidecarInfo(port, token)
    M->>W: load app://dozu (preload gets apiBase, token)
    W->>A: API calls with token
    Note over S,A: process exits → restart on same port and token
    U->>M: quit
    M->>S: stop() on before-quit
```

If the start fails, the window shows an error page with Retry and Quit instead of a blank screen.

## 6. How `app://dozu` requests are resolved

```mermaid
flowchart TD
    Q[request app://dozu/path] --> T{path traversal?}
    T -->|yes| X[404]
    T -->|no| LOC{has locale prefix?}
    LOC -->|no| RD[redirect to stored locale]
    LOC -->|yes| F{file exists in ui/?}
    F -->|yes| RNG{Range header?}
    F -->|no| SH{dynamic route?}
    SH -->|yes| PH[serve _ placeholder shell / RSC payload]
    SH -->|no| X
    RNG -->|yes| P206[206 with Content-Range, or 416]
    RNG -->|no| OK[200 via file:// fetch]
    P206 --> H[add CSP + accept-ranges]
    OK --> H
    PH --> H
```

## 7. Verification

| Check | Result |
|---|---|
| Desktop unit tests (supervisor, real child process, protocol, navigation, platform, locale, pipe-lines) | 36 / 36 |
| API jest (desktop config) | 3 / 3 |
| `turbo run build typecheck test --filter=dozu-desktop` | passed |
| `turbo run dev` | reached ready |
| `apps/web` `tsc --noEmit` | clean |
| Electron smoke, normal scenario | 12 / 12: UI load, runtime API base, CORS preflight, token rejection, pdf worker, Range 206, Unicode data dir, stored locale and redirect, crash restart on same port, renderer reachable after restart |
| Smoke, failure scenario | 2 / 2: error page shown |
| Smoke, hold scenario | 2 / 2: second instance exits, `second-instance` fires |
| After quit | Local Service port closed |

## 8. Problems met and how they were solved

| Problem | Cause | Fix |
|---|---|---|
| Local Service crashed inside Electron | Electron 33 (Node 20) cannot `require()` ESM-only nanoid 5 | Upgraded to Electron 39.8.10 (Node 22) |
| CORS preflight failed | Custom `x-dozu-launch-token` header not allowed | Added it to `allowedHeaders` in desktop mode |
| Port stayed open after quit in smoke | `app.exit()` skips `before-quit` | Use `app.quit()` and an external port-closed check |
| `pnpm install` risked husky hook | `prepare` changes shared `core.hooksPath` | Install with `--ignore-scripts`, then run Electron's `install.js` |
| Navigation test failed | `URL.origin` is opaque for custom schemes | Compare protocol + host |
| Range returned 200 without `Content-Range` | `net.fetch(file://)` ignores Range | Build the 206 ourselves with a tested `parseByteRange` |
| Root `predev`/`prebuild` broken | `tooling/` deleted in a787a92 (pre-existing) | Use `npx turbo` |

## 9. Review round and fixes

```mermaid
flowchart LR
    R[Review of PR #98] --> F1[1 stop during start<br/>is not a failure]
    R --> F2[2 bound the wait for<br/>a sidecar ignoring kill]
    R --> F3[3 navigation by<br/>protocol + host]
    R --> F4[4 one retry at a time,<br/>error page only]
    R --> F5[5 own 206 for Range]
    R --> F6[6 flush last partial<br/>log line]
    F1 & F2 & F3 & F4 & F5 & F6 --> C[one commit each, pushed]
    C --> MG[merge dev: only pnpm-lock.yaml conflicted<br/>→ took dev's, regenerated]
```

## 10. Known open items

- The launch token is enforced on `/health` only.
- The UI lands on `/en/welcome`.
- The Local Service still logs Postgres/Redis errors.
- No packaging or code signing yet.
- The font download needs internet at build time.
- The 17-check page sweep was not re-run on Electron 39.
- Root `tooling/*.cjs` scripts are missing (pre-existing).
- The first commit is one large scaffold commit made before the commit-per-step rule; splitting it needs a force-push.
