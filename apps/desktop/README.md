# dozu-desktop

The Desktop App: an Electron shell that starts the Local Service, waits until it is ready, and loads the UI.
Decisions: `GLOSSARY.md`, `docs/adr/0004`, `0007`, `0009`.

```
src/main.ts                      app lifecycle: single instance, data dir, windows, quit
src/preload.ts                   exposes window.dozu { apiBase, launchToken (from main over IPC), setLocale, retry, quit }
src/supervisor/                  sidecar supervisor (generic) + launchers
src/service/local-service.ts     the Local Service (apps/api) as a sidecar spec
src/protocol/app-protocol.ts     app://dozu request resolution (locale redirect, route shells, 404, CSP)
src/platform/                    everything OS-specific (ADR 0004): data folder, window-close policy
src/settings/locale-store.ts     Learner's stored language, <data dir>/settings.json
src/secrets/                     Provider secrets: vault (safeStorage), message handler, protocol (ADR 0010)
scripts/build-ui.cjs             builds apps/web as a static export into ui/ (DOZU_TARGET=desktop)
scripts/smoke.cjs                end-to-end check against the real app
```

## Commands

From the repo root (`pnpm install --filter dozu-desktop --filter api-services --filter dozu-ui-service --ignore-scripts`
first; then `node apps/desktop/node_modules/electron/install.js` once, because scripts are off).

| | |
|---|---|
| `pnpm --filter dozu-desktop build` | compile the main process and build the UI export (`dist/`, `ui/`) |
| `pnpm --filter dozu-desktop dev` | compile, build the Local Service (skipped when `DOZU_API_ENTRY` names one) and open Electron (needs `ui/`) |
| `pnpm --filter dozu-desktop test` | unit and process tests (vitest) |
| `pnpm --filter dozu-desktop smoke` | launches the real app three times and checks it end to end, including a Provider key through the real `safeStorage` (add, no plaintext on disk, survives a service restart, remove; reported as skipped when the OS cannot encrypt) and embeddings inside the real utilityProcess (reported as skipped when `apps/api/models` has no model files) |
| `pnpm --filter dozu-desktop smoke:db` | launches the real app on one data folder: second launch, quit, hard kill, damaged database (needs only `tsc`) |
| `npx turbo run build --filter=dozu-desktop` | the same through turbo; builds `api-services` first |
| `npx turbo run dev --filter=dozu-desktop` | dev through turbo |
| `pnpm --filter dozu-desktop package` | unsigned Windows x64 installer `.package/out/Dozu-Setup-<version>.exe`, and the app it installs in `.package/out/win-unpacked` (build first) |
| `pnpm --filter dozu-desktop smoke:packaged [folder]` | runs the smoke scenario in a packaged `Dozu.exe` (default: `win-unpacked`) |

For live UI editing run `pnpm dev:web` and start the desktop dev with `DOZU_UI_URL=http://localhost:3000`.

## Packaging

`package` needs the build (`apps/api/dist`, `dist/`, `ui/`) and a full `pnpm install`. It fetches the embedding
model if it is missing, stages the Local Service and the Copilot runtime, and runs `electron-builder`
(`electron-builder.yml`). Beside `app.asar`, in `resources/`:

| | |
|---|---|
| `api/` | the built Local Service with its production dependencies, at the lockfile's versions (`scripts/stage-api.cjs`); only the Windows x64 native binaries |
| `models/` | the embedding model, since a packaged app fetches nothing at runtime |
| `copilot/` | the Copilot runtime and its licence (ADR 0011) |

The result is an NSIS installer (per user, no administrator rights, uninstalling keeps the Learner's data) with the
default Electron icon, unsigned. Still to do in #87: upgrade over an installed version, the Visual C++ runtime (#86),
an icon, and a choice at uninstall between keeping and deleting the Learner's data.

CI (`.github/workflows/desktop-windows.yml`) is run by hand (Actions > Desktop App (Windows) > Run workflow). It
packages on `windows-latest`, installs the installer silently, starts the installed app through the smoke scenario,
uninstalls it, and then creates the tag `v<version>` and a GitHub release holding the installer. The version is typed
in or defaults to `0.1.<run number>`; the release is a pre-release unless switched off, and "Publish a release" can be
switched off to build and check only. Typecheck, test and lint run beside the build and are reported in the release
notes, they do not stop a release. There is no code signing (#91), no auto-update and no secret: the release uses the
run's own token.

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

The port is chosen at launch, so it cannot be built into the export. The preload asks main for the address and the
launch token over IPC (`dozu:launch-config`) and exposes them as `window.dozu.apiBase` / `window.dozu.launchToken`.
In the desktop build `build-ui.cjs` rewrites `process.env.NEXT_PUBLIC_API_URL` and
`..._API_STREAM_SSE_URL` to `window.dozu.apiBase`, and `apiUrl()` in `apps/web/src/lib/desktop-target.ts`
prefixes the few relative `/api/...` fetches (ImportPanel).

## Protecting the Local Service (per-launch token)

Without a login, any local process or web page could call the Local Service, so:

- **Loopback only, random port.** The supervisor picks a free port and passes `HOST=127.0.0.1`; the service binds
  `127.0.0.1` itself whenever it runs as the Desktop App (`listenHost()`), whatever `HOST` says.
- **Secret per launch.** The supervisor generates 32 random bytes (hex) and gives them to the service as
  `DOZU_LAUNCH_TOKEN` in its environment: not in its arguments, not on disk, not in `desktop.log`. A restart after a
  crash reuses it (the UI already holds it); the next launch gets a new one.
- **Every `/api` route needs it.** `app.use('/api', launchTokenGuard(), router)` in `apps/api/src/index.ts` answers
  `401` without the `x-dozu-launch-token` header (constant-time compare), for plain, upload and SSE routes alike;
  `/health` takes the same header. Socket.IO connections send it in the handshake `auth` (`launchToken`). If a
  Desktop App service starts without a token it refuses everything. The Website build (no token configured) is unchanged.
- **CORS is the Desktop App origin only.** `app://dozu` (plus the dev UI origin in `dozu-desktop dev`), never `*`;
  the same list is used for Socket.IO.
- **The UI attaches it.** Only the app://dozu (or dev UI) *top frame* gets the token from main
  (`window/launch-config.ts`): not iframes, the error page or other sites, and not through the renderer's command line.
  In `apps/web` the axios client, the raw `fetch` calls to the API, fetch-based SSE and the Socket.IO client add it
  (`launchTokenHeaders()` in `lib/desktop-target.ts`). A native `EventSource` cannot send headers and the token
  must not go in a URL (request logs), so in the desktop build `openEventSource()` (`lib/event-source.ts`) streams with
  `fetch`. Never attach the token to a third-party URL (presigned storage links, YouTube...).
  Signed file URLs (`/api/upload/local/...`) are `/api` routes too: the signature authorizes the file and the token
  is still required. For a URL the server handed out, use `fetchStoredFile()` (`lib/stored-file.ts`) or
  `launchTokenHeadersFor(url)`, which add the token only when the URL is on the Local Service.
- **Rule for new code:** anything that reaches the Local Service must send the header. Embedding an API URL in
  `<img>`, `<iframe>`, `<audio>` or `window.open` cannot, so fetch the bytes with the header and use a blob URL.

## YouTube

- **Captions** come from YouTube itself, fetched by the Local Service (`apps/api/src/services/youtube`) through
  `youtubei.js`. It uses YouTube's undocumented player API, so a change on YouTube's side can break it; no key or
  third-party service is involved. It needs a connection.
- **Playback** is a plain `<iframe>` controlled by `postMessage` (`YoutubeEmbedPlayer` in `apps/web`). YouTube's
  IFrame script is deliberately not loaded: it would run next to the launch token, and the CSP refuses it.
- **Referer:** YouTube answers "Error 153" to an embed without one, and a page at `app://dozu` sends none, so main
  adds the app's own to embed requests (`src/window/youtube-referer.ts`).

## One owner of the database folder, and backups (ADR 0008)

PGlite has no locking and never fsyncs, so three layers protect the data folder:

1. **Electron single-instance lock** (`main.ts`): a second launch focuses the first window and exits before it reads
   or starts anything.
2. **Lock file** `<data dir>/dozu.lock`, taken by `openDesktopDatabase` (apps/api `desktop/db/dataDirLock.ts`)
   before PGlite is touched. A second opener gets `DataDirLockedError`. The file is created complete in one atomic
   step (temp file + hard link). A lock is stale only when its owner is provably gone: the pid no longer exists, or
   it now belongs to a process that started after the lock was written (pid reuse). A live owner is never displaced
   because the file looks old (sleep, a long synchronous PGlite call). Taking over a stale lock is serialised by a
   short guard file, and the owner re-checks every 10 s that the file is still its own (it puts it back if deleted,
   and logs a warning if another process took it over). If the owner's start time cannot be read, the error says to
   delete `dozu.lock` by hand when no Dozu is running.
3. **Backups** (`desktop/db/backups.ts`): `dumpDataDir('gzip')` every 15 minutes and on clean exit into
   `<data dir>/backups/`; each kind is rotated on its own (8 periodic, 3 exit, 3 manual), ordered by file time,
   never deleting the file just written. The database folder is opened up to 3 times; only if it still fails with an
   error that is not environmental (EBUSY, EPERM, ENOSPC, out of memory...), or has files but no `PG_VERSION`, is it
   moved aside as `database.damaged-<time>` and the newest backup that loads restored. Environmental errors leave the
   data untouched and ask the Learner to retry. Written with `fs.promises` only (`fs.cpSync` fails on non-ASCII
   paths on Node 22 for Windows).

`utilityProcess.kill()` is a hard terminate on Windows, so on quit the supervisor first posts `dozu:shutdown`
(`requestStop`) and waits up to `gracefulStopMs` (45 s) for the Local Service to close the database and exit; only then
does it kill. It waits only for a service that announced support (`dozu:shutdown-supported`, posted by
`closeDatabaseOnShutdownMessage(process.parentPort, close)`); one that never registered the handler is killed at once,
and a quit during start-up leaves the process to `stop()` instead of killing it. `apps/api/src/index.ts` registers the
handler and closes its HTTP server; when it opens the desktop database it must close that there too.

## Leaving the page while a generation streams

A v4 generation is not kept, so the web page (`useGenerateStream`) cancels `beforeunload` while one streams. Electron
then blocks the unload silently unless Main answers `will-prevent-unload`: `window/leave-guard.ts` shows a native
`dialog.showMessageBoxSync` (Stay is the default and Esc; text in the stored locale) and "Leave" calls
`event.preventDefault()`, which lets the window close. With nothing generating the page has no handler, so close, reload
and the error page's Quit are never asked. A quit (`app.quit()`, File > Exit) closes the window **first** and only then
stops the Local Service (`before-quit` in `main.ts`), so "Stay" cancels the quit while the service is still running.
The dialog is synchronous and blocks Main while open; the stream goes renderer to Local Service directly, so it keeps
running.

## Provider secrets (ADR 0010)

API keys for Providers (and later sign-in tokens) are encrypted with Electron `safeStorage` and kept in
`<data dir>/provider-secrets.json`: `{"version":1,"entries":{"<connection id>":{"cipher":"<base64>","hint":"...abcd"}}}`.
Each entry has its own ciphertext, so one that cannot be decrypted breaks only itself. Writes are atomic (temp file +
rename) and run one at a time. `src/secrets/secret-vault.ts` is the vault; `secret-channel.ts` answers requests.

- **The main process is the only one that encrypts or decrypts.** The Local Service never gets a secret in its
  environment, arguments or database. When it needs one it posts a `dozu:secret-request` over `process.parentPort`
  (`status`, `put`, `get`, `delete`, `describe`) and main answers with `dozu:secret-reply`, matched by `requestId`.
  `utilityProcessLauncher` takes an `onMessage` handler and binds it to every child it forks, so a service restarted
  after a crash is answered on its own channel. The renderer has no IPC to read a secret; `describe` returns ids and
  the last four characters only (`hint`, empty for short keys), never values. The two copies of the message names
  (`src/secrets/secret-protocol.ts` and `apps/api/src/ai/secretProtocol.ts`) are pinned by `test/secret-contract.test.ts`.
- **When `safeStorage` is unavailable** (the OS cannot encrypt, or on Linux the `basic_text` backend, which uses a
  fixed key), connections that need an API key cannot be added: `put` answers `unavailable` and writes nothing. There is
  no plaintext fallback. Connections without a key (a local address) keep working.
- **When a secret cannot be decrypted** (a profile copied to another machine or user, a reset Windows password, a
  damaged entry), `get` answers `undecryptable` and that connection has to be re-entered. Nothing crashes and the other
  entries stay readable. A `provider-secrets.json` that is not valid JSON reads as empty and is moved aside to
  `provider-secrets.json.damaged-<time>` before the next write, never overwritten.
- **What this does and does not protect.** On Windows the data is protected with DPAPI. That keeps other Windows users
  and other machines out of the file, but any app running as the same Windows user can decrypt it. Dozu does not claim
  more than that. macOS uses the Keychain and Linux the desktop's password manager.
- **Outside the Desktop App** (the Website development build) there is no secret store; point the service at a Provider
  with the `DOZU_DEV_AI_*` environment variables instead.

## Embeddings (ADR 0006)

The Local Service embeds text itself with `onnxruntime-node` in a worker thread (`apps/api/src/embedding/README.md`); the
Desktop App starts no Python and no second process for it. Main only tells the service where the model files are:

- **Packaged:** `DOZU_EMBEDDING_MODEL_DIR=<resources>/models/paraphrase-multilingual-MiniLM-L12-v2`
  (`resolveEmbeddingModelDir` in `src/service/local-service.ts`). `package` puts the files there (see Packaging).
- **Development:** not set, so the service uses `apps/api/models/…`; fill it once with
  `pnpm --filter api-services model:fetch`.
- `DOZU_EMBEDDING_MODEL_DIR` in the environment overrides both.

The model is not loaded at start-up; the first embedding loads it (~1 s) after checking every file's SHA256. A missing or
altered file answers 503 with what to do, and the next request tries again. The smoke checks that the model is idle at
start, that Vietnamese (composed and decomposed) embeds to the Python service's vector inside the real utilityProcess,
and that `/health` keeps answering while the model loads.
