# dozu-desktop

The Desktop App: an Electron shell that starts the Local Service, waits until it is ready, and loads the UI.
Decisions: `GLOSSARY.md`, `docs/adr/0004`, `0007`, `0009`.

```
src/main.ts                      app lifecycle: single instance, data dir, windows, quit
src/preload.ts                   exposes window.dozu { apiBase, launchToken, setLocale, retry, quit }
src/supervisor/                  sidecar supervisor (generic) + launchers
src/service/local-service.ts     the Local Service (apps/api) as a sidecar spec
src/protocol/app-protocol.ts     app://dozu request resolution (locale redirect, route shells, 404, CSP)
src/platform/                    everything OS-specific (ADR 0004): data folder, window-close policy
src/settings/locale-store.ts     Learner's stored language, <data dir>/settings.json
scripts/build-ui.cjs             builds apps/web as a static export into ui/ (DOZU_TARGET=desktop)
scripts/smoke.cjs                end-to-end check against the real app
```

## Commands

From the repo root (`pnpm install --filter dozu-desktop --filter api-services --filter dozu-ui-service --ignore-scripts`
first; then `node apps/desktop/node_modules/electron/install.js` once, because scripts are off).

| | |
|---|---|
| `pnpm --filter dozu-desktop build` | compile the main process and build the UI export (`dist/`, `ui/`) |
| `pnpm --filter dozu-desktop dev` | compile and open Electron (needs `ui/` and `apps/api/dist`) |
| `pnpm --filter dozu-desktop test` | unit and process tests (vitest) |
| `pnpm --filter dozu-desktop smoke` | launches the real app three times and checks it end to end |
| `npx turbo run build --filter=dozu-desktop` | the same through turbo; builds `api-services` first |
| `npx turbo run dev --filter=dozu-desktop` | dev through turbo |

For live UI editing run `pnpm dev:web` and start the desktop dev with `DOZU_UI_URL=http://localhost:3000`.

## The supervisor

`SidecarSupervisor` runs one sidecar: it assigns a loopback port and a launch token, starts it through a
`Launcher`, probes the readiness path (sending the token) until it answers 200, restarts it after a crash on
the **same** port and token (the UI already holds that address), and stops it on quit. Past the restart budget
it ends in `failed`, which the app shows as an error page with a Try again button.

A launcher turns a spec into a process. The Local Service uses `utilityProcessLauncher` (Node inside Electron).
A future Rust or Go service (ADR 0007) uses `childProcessLauncher(binaryPath, args, recipe)` with another
`SidecarSpec`; nothing in the supervisor changes. Both are covered by tests (`test/supervisor-process.test.ts`
drives a real child process).

## How the UI finds the Local Service

The port is chosen at launch, so it cannot be built into the export. Main passes
`--dozu-api-base=<url>` and `--dozu-launch-token=<token>` as renderer arguments; the preload exposes them as
`window.dozu`. In the desktop build `build-ui.cjs` rewrites `process.env.NEXT_PUBLIC_API_URL` and
`..._API_STREAM_SSE_URL` to `window.dozu.apiBase`, and `apiUrl()` in `apps/web/src/lib/desktop-target.ts`
prefixes the few relative `/api/...` fetches (ImportPanel). The Local Service allows the `app://dozu` origin
when started with `DOZU_DESKTOP=1`, and answers `/health` only with the right `x-dozu-launch-token`.
