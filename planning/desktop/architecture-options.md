# Dozu desktop architecture options

2026-12-06 · brainstorm, read-only investigation of `dev` @ `a787a92` · vocabulary follows *codebase-design*: **module**, **interface**, **seam**, **adapter**, **depth**.

Fixed inputs: Windows desktop app, open source, one local person, no accounts/classes/plans/payments, dev-only admin, users bring their own AI providers, Redis removed, no size budget. **The bar is that the app reliably launches.** The website build stays as a dev build. Embedding/vector storage is researched elsewhere, so this document only reserves a seam for it.

Archived findings reused (`git show 651667a^:planning/architecture-proof/report.md`, `…/windows-cache/decision.md`):

- Electron `utilityProcess` can run Next 14 standalone, but only with **both bind and origin set to `localhost`**. The trace closure needed staging. `sharp` was missing, and topic SSR threw `ReferenceError: location is not defined`.
- Compiled Express exited before readiness because of eager optional providers (`BACKEND_BASE_URL`, PayOS, eager Redis). PayOS has since been removed (`8e7b7d1`).
- EDB PostgreSQL 17.12 portable binaries passed initdb, start/stop/restart and backup checks, plus BullMQ 6.7.6 on its PostgreSQL backend (12 checks). **They failed with a Vietnamese (non-ASCII) path**: initdb could not open its password file. An inherited stdout pipe hung the launcher, and file-backed logs fixed it.
- Selected direction: PostgreSQL-backed durable state plus a bounded in-process cache. No Redis-compatible server.

---

## 1. How `apps/web` talks to `apps/api`, and what Next.js features it really uses

| Concern | Finding | Evidence |
| --- | --- | --- |
| API base URL | Built in at build time: `NEXT_PUBLIC_API_URL` → axios `baseURL = ${url}/api`; SSE uses `NEXT_PUBLIC_API_STREAM_SSE_URL` | `apps/web/src/api/axios.ts:7-14`, `hooks/useEventSource.ts:13`, `configs/appConfig.ts` |
| Auth transport | `Authorization: Bearer` taken from `localStorage.user.accessToken`. A 401 triggers `POST /auth/refresh-token` with `withCredentials` (cookie), and failure redirects to login. A 402 opens the upgrade modal | `api/axios.ts:33-120` |
| Raw `fetch` | Some services call `${API_BASE_URL}` directly (`services/activity`, `services/profile`). **`ImportPanel.tsx:228-277` calls relative `/api/content/upload/*`**, which reaches the Next origin, and no Next route exists for it (it only works behind a same-origin proxy) | grep |
| Realtime | `EventSource` for generation and mindmap jobs; `socket.io-client` in `useWebSocket.ts`, `useQuizActivityWebSocket.ts` (classroom) | hooks |
| Server Actions | Only `i18n/messages.ts` carries `'use server'`, and it is called as a plain function from the locale layout, so it does not need to be a server action | `i18n/messages.ts:1` |
| Next API routes / `route.ts` | **None** | `find src -name route.ts` |
| SSR data fetching / RSC data | **None.** No `next/headers`, `cookies()`, `generateMetadata`, `revalidate` or server `fetch`. 78 of 84 `page.tsx` files are `'use client'`. The server-side layouts only load i18n messages | grep |
| Middleware | `next-intl` locale routing only (`en`, `vi`); no auth logic | `src/middleware.ts`, `i18n/routing.ts` |
| Rewrites | `/api/proxy/* → youtube.com` (no call sites found, so it looks unused) | `next.config.js` |
| Images | `next/image` in 12 files, remote patterns for Cloudinary/Unsplash/Framer. The optimizer needs `sharp` at runtime | `next.config.js` |
| Dynamic segments | 25 dynamic route directories. After deleting class-based/teacher/activities/admin-plans, **about 9 personal trees remain** (`topics/[topicId]`, `quiz/[topicId]` plus history/result, `mindmap/[topicId]`, `mindmap/view/[topicId]`, `mindmap/nodes/[id]`, `feynman/[topicId]`, `question/edit/[topicId]`, `admin/users/[id]`). 27 `useParams` call sites sit outside the classroom areas | find/grep |

**Verdict: the UI is a client-rendered SPA hosted by Next.** At runtime the Next server contributes only locale routing, dynamic route matching and image optimization. No business data flows through it. So the UI *can* be a static export (`output: 'export'`) if three problems are solved:

1. The **dynamic segments**. Export requires `generateStaticParams`, so either prerender a placeholder param and have the protocol handler fall back to it, or move ids to query strings.
2. **`next-intl` middleware**, which export does not support. Use static `[locale]` params plus a root redirect page.
3. **`next/image`**, which needs `images.unoptimized: true`.

Removing the `'use server'` directive from `messages.ts` is also needed. None of this has been proven yet; it is the main open question for Option B.

---

## 2. Redis / BullMQ / ioredis inventory and replacements

Key observation: the "PUBSUB" Redis instance is **never used for publish/subscribe**. It is a second key-value connection. The only event channel is BullMQ `QueueEvents`. In the current flow, AWS Lambda is the *producer*: `libs/aws/lambda/generate/handler.ts` pushes results into a BullMQ queue, and the API worker consumes them and caches the result for SSE delivery. On the desktop there is no Lambda, so the queue's real job becomes "run LLM generation in the background with retries, then notify SSE".

| # | Location (file:line, `apps/api/src/`) | What it does | Class | Desktop replacement |
| --- | --- | --- | --- | --- |
| R1 | `libs/bullmq/bullmq.ts:1-209` (`new Queue` :42, `QueueEvents` :69, `new Worker` :124, connection from the PubSub Redis :27) | Generic BullMQ wrapper (queue, worker, events, `getJob`) | **Job queue** | `JobQueue` seam → PostgreSQL adapter (see below) |
| R2 | `services/generative/pub-sub/pubSub.generate.ts:5-46` | Subclass that routes job completion to `generativeService.checkStatusDataGeneratedCache` | Job queue (completion events) | `JobQueue.onSettled(kind, handler)` in process |
| R3 | `services/generative/v3/generative.service.ts:84` (worker, concurrency 2), `:514` (`addJob`, 3 attempts, exponential 5 s), `:338` / `:557` (`getJob`/`getState`) | Generation jobs, retries, status | Job queue | Same. Status comes from a `generation_job` row |
| R4 | `generative.service.ts:146` (job index → meta, TTL 5 min), `:206` (`{type}:result:{jobId}`, TTL 5 min), `:325`, `:562`, `:601` (reads with a 5× retry loop) | Short-lived **result handoff** between worker and SSE/poll | Cache (functions as storage) | Store `result jsonb`, `status`, `error` on the `generation_job` row. No TTL cache; prune completed rows after N days |
| R5 | `libs/aws/lambda/generate/handler.ts:4-71` | Lambda pushes results into the BullMQ queue through ioredis | Job queue (cross-process producer) | **Delete for desktop.** Generation runs in the local backend |
| R6 | `services/generative/llm/core/baseLLM.abstract.ts:207, 226, 234, 237, 327, 337, 498` | Per-API-key requests-per-minute and requests-per-day counters used to rotate through the admin-managed key/model pool | **Rate limit** | Bring-your-own provider: drop pool rotation. If client-side throttling is wanted, keep an in-memory sliding window per provider. Losing the counters on restart does no harm |
| R7 | `services/generative/llm/core/rateLimitManager.ts:93, 115, 140, 164` | Model cooldown after a 429, with TTL | Rate limit / cache | In-memory TTL map (`lru-cache` with `ttl`) behind a `Cache` seam |
| R8 | `services/schedule/schedule.service.ts:133, 147` | Memoizes the generated personal schedule (TTL) | Cache | Bounded in-process LRU with TTL (disposable) |
| R9 | `services/schedule/schedule.service.ts:180` (route `POST /schedule/batch/session`) | **User schedule edits written only to Redis** (data is lost on expiry) | Cache misused as storage (a bug) | **Persist in PostgreSQL** (new table or columns), then invalidate the LRU |
| R10 | `services/subscription/usage/featureUsage.service.ts:49-112`, `featureRecovery.service.ts:35` | Plan quota counters | Rate limit (quota) | **Delete** (no plans). Remove `featureLimit.validator` from routes |
| R11 | `utils/embedding/embeddingGenerator.ts:36-37`, `libs/redis/wordFrequency/redisWordFrequency.ts` | Term and document frequencies for IDF. **Read only: `incrementTermFrequencies` has no callers, so the values are always 0** | Cache (corpus statistics) | Move behind the embedding/vector seam. Compute from a SQL table if it is still wanted; otherwise remove |
| R12 | `libs/websocket/notification.websocket.ts:105-297` | socket ↔ user presence sets | Session/presence | The service is already disabled (`index.ts` comments out its init). For desktop use an in-memory `Map<userId, Set<socketId>>`, or delete it |
| R13 | `libs/redis/default/redisDefault.ts:26`, `pub-sub/redisPubsub.connect.ts:30`, `recommendation/redisRecommendation.ts:26`, `redis.connect.ts:342-346` | **Connect on import**, which is part of why the API could not reach readiness | Infrastructure | Delete the whole `libs/redis` tree and remove the `ioredis` dependency |
| — | `config/middlewares/rate-limit.config.ts`, `index.ts:49` | `express-rate-limit` with the default memory store, production only | Rate limit (no Redis) | Disable on loopback; protect with the launch token instead (§4) |
| — | `services/notification/notification.scheduler.ts`, `services/subscription/usage/featureUsage.job.ts`, `utils/quiz/classQuizScheduler.job.ts` | `node-cron` in process (no Redis). Notification scheduler is disabled; the class quiz scheduler is classroom code | Scheduling | Delete classroom/plan jobs. Any survivor becomes a `JobQueue` scheduled job or stays `node-cron` |

### Proposed replacement: two small deep modules, not a Redis look-alike

The point is **not** to recreate the Redis interface (`get/set/incr/expire/hset`). That interface is shallow, and it is what let schedule edits and quota counters hide in a cache. Instead:

```ts
// Durable work. One adapter per runtime. Callers never see the backend.
interface JobQueue {
  enqueue<K extends JobKind>(kind: K, payload: JobPayload<K>, opts?: { retries?: number; delayMs?: number; dedupeKey?: string }): Promise<JobId>;
  status(id: JobId): Promise<{ state: 'queued'|'running'|'succeeded'|'failed'; result?: unknown; error?: string; attempts: number }>;
  work<K extends JobKind>(kind: K, handler: (payload: JobPayload<K>, ctx: { jobId: JobId; progress(p: unknown): void }) => Promise<unknown>, opts?: { concurrency?: number }): void;
  onSettled(kind: JobKind, listener: (id: JobId, outcome: Settled) => void): Unsubscribe;
  stop(): Promise<void>;            // drain on shutdown
}

// Disposable values only. Correctness must never depend on a hit.
interface Cache {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T, ttlMs: number): void;
  delete(prefix: string): void;
}
```

| Adapter for `JobQueue` | Pros | Cons | Verdict |
| --- | --- | --- | --- |
| **pg-boss** on the app PostgreSQL | Mature and MIT. Retries, backoff, delay, singleton/dedupe keys, cron schedules and archiving. Uses `SKIP LOCKED`, no LISTEN connection required. Plain `pg`. Works the same in the website dev build | Not runtime-tested in the archive. Adds its own schema (`pgboss`) and migrations | **Recommended** |
| BullMQ 6.x PostgreSQL backend (archived pick) | Proven in the archive (12 checks). Keeps BullMQ's Queue/Worker/QueueEvents interface | Requires a v5→v6 major upgrade. The backend is newer. Uses LISTEN connections. Preserving the BullMQ interface buys little now that BullMQ is touched only in R1–R3 | Fallback; keep the archived proof |
| Hand-rolled `generation_job` table plus an in-process runner (`p-queue`) | No dependency. Easy to reason about. Recover on boot by marking `running` → `queued` | Retry, backoff and dedupe have to be written and tested by us | Fine if pg-boss misbehaves; the queue load is tiny (one user, concurrency 2) |
| Pure in-memory (`p-queue` only) | Simplest | Jobs and results vanish on crash/restart | Test adapter only |

`Cache` adapter: `lru-cache` (bounded `max`, per-entry `ttl`) in the backend process. Two adapters exist (LRU, and a no-op for tests), so the seam is real.

**Rule:** anything a user created or would miss after a restart (schedule edits, job results, settings) goes to PostgreSQL. Only regenerable values (schedule memo, cooldowns) go in `Cache`.

---

## 3. Candidate architectures

The backend changes are **the same in all three** (§4 seams, §2 Redis removal, lazy optional providers, embedded migrations). The options differ in the **UI host**, the **shell**, and the **DB adapter**.

### Database sub-decision (applies to every option)

| | PostgreSQL 17 portable (EDB binaries) | PGlite (Postgres compiled to WASM, in process) | SQLite |
| --- | --- | --- | --- |
| Schema/ORM migration cost | **None.** 105 model files, 42 `pgEnum`, 17 `jsonb`, arrays, `serial`, `vector(384)`, 15 `ilike`, 88 raw ``sql`` templates, `<=>` all keep working | Low to medium: same dialect, swap `drizzle-orm/node-postgres` → `drizzle-orm/pglite`, re-type `Transaction`. pgvector is available as a PGlite extension | **High**: rewrite the schema to sqlite-core, replace enums/jsonb/arrays/`ilike`/raw SQL, and vector needs `sqlite-vec` |
| Launch reliability | A separate process to supervise: initdb on first run, port, `postmaster.pid` left behind after a crash, antivirus, **failure on a non-ASCII path (already seen)** | No process, no port, no pid file. Node `fs` handles Unicode paths | Best (a single file) |
| Queue support | pg-boss / BullMQ-PG work over `pg` | Single connection, no `pg` wire. pg-boss would need its `db` executor adapter (untested). BullMQ-PG is out | Hand-rolled only |
| Tools and recovery | `pg_dump`/`pg_restore`, `psql`, standard backups (proven) | `dumpDataDir` tarball, WASM `pg_dump` from pglite-tools; younger ecosystem | File copy |
| Concurrency and perf | Full | Queries serialized; WASM heap limit; fine for one user | Fine |

**Pick: keep PostgreSQL 17 portable** (zero schema churn, proven binaries, works with the queue). **PGlite is the named fallback** if the first prototype (§5) cannot make native PostgreSQL launch reliably under a non-ASCII profile and after a hard kill. SQLite is rejected because of migration cost.

Migration provenance: `apps/api/drizzle` does not exist in this repo. The 20 historical migrations live only in the git-ignored `dozu-api-service/drizzle/`. Desktop needs a **committed baseline migration**, generated from `src/models` after removing the classroom/plan/payment tables, and applied by `drizzle-orm/migrator` at backend boot. The website dev build uses the same chain.

---

### Option A: Electron + Next standalone server + one Node backend + PostgreSQL (+ lazy embedding sidecar)

```
electron.exe (main = Supervisor; single-instance lock)
 ├─ BrowserWindow (sandboxed renderer) ──http://localhost:<uiPort>──┐
 ├─ utilityProcess: Next standalone server.js  <────────────────────┘
 │        (UI only; serves pages/chunks; locale middleware)
 ├─ utilityProcess: dozu-backend (Express + JobQueue worker + SSE + socket.io)
 │        └─ http://localhost:<apiPort>/api  (renderer calls directly, CORS + launch token)
 ├─ child: postgres.exe (pg_ctl, loopback, random port, DOZU_DATA_DIR\pg)
 └─ child (lazy, optional): embedding sidecar (Python/ONNX) behind EmbeddingIndex seam
```

- **Reused:** all of `apps/web` as it is (SSR shell, middleware, dynamic routes), all of `apps/api`, the archived utilityProcess harness and standalone staging scripts.
- **Must change:** the backend seams (§4). Set `images.unoptimized` or ship `sharp`. Fix the `location` SSR crash (guard or `dynamic(..., { ssr:false })`). Keep the localhost bind/origin workaround. Generate `NEXT_PUBLIC_API_URL` at **runtime**, because baked env cannot know a random port (use a fixed port or a `/runtime-config.js` injected by the supervisor). Replace the auth/refresh flow in the web client.
- **Launch risks:** four supervised processes and two dynamic ports. Next standalone module-closure drift on every rebuild (the archive needed repair scripts). Localhost and IPv4/IPv6 behaviour. Next cold start (about 4.8 s to HTTP-ready in the archived run). Hydration crashes from SSR-only code paths.
- **Effort:** UI host **S–M** (already proven) plus shared backend **M–L**.
- **Website dev build:** unchanged: `next dev` plus `nodemon` API plus a local PostgreSQL.

### Option B: Electron + Next static export on `app://` + one Node backend + PostgreSQL (+ lazy embedding sidecar)  ← recommended

```
electron.exe (main = Supervisor; single-instance lock; protocol.handle('app'))
 ├─ BrowserWindow (sandboxed) loads app://dozu/en/...   (files from resources/ui, no server)
 │     preload exposes { apiBase, launchToken } via contextBridge
 │        └──── fetch/EventSource/socket.io ──> http://127.0.0.1:<apiPort>/api
 ├─ utilityProcess: dozu-backend  (Express app + JobQueue(pg-boss) + Cache(LRU) + SSE)
 │        reports {port} to main via parentPort once migrations + listen succeed
 ├─ child: postgres.exe  (started and checked by main before the backend)
 └─ child (lazy, optional): embedding sidecar, started on first use, never blocks launch
```

- **Reused:** all UI components, stores, services and pages (they are client components), and all of `apps/api` business logic, unchanged behind the seams. The supervisor, PostgreSQL bootstrap and backend are identical to Option A, which makes the UI host a replaceable **seam** (`UiHost.url()` returns either `app://dozu/` or `http://localhost:<p>/`). If the static export fails, fall back to A without touching anything else.
- **Must change (UI):**
  - `next.config.js`: when `DOZU_TARGET=desktop`, set `output: 'export'`, `images.unoptimized`, and drop rewrites.
  - Exclude `middleware.ts` from the desktop build and add a root `page.tsx` that redirects to `/en`, with `generateStaticParams` for `[locale]`.
  - Dynamic routes: prerender a `_` placeholder param, have `protocol.handle` map `/<locale>/topics/<id>/…` → `/<locale>/topics/_/…` (HTML and `.txt` RSC payload), and replace the 27 `useParams` reads with one `useRouteParam()` hook that parses `location.pathname`. Alternative: convert the ~9 trees to `?id=` query params.
  - Remove `'use server'` from `messages.ts`.
  - Replace the axios auth interceptor with a runtime `apiBase` plus `X-Dozu-Launch` header.
  - Delete class/teacher/activities/payment/plan/auth pages from the desktop build.
- **Launch risks:** one fewer process and no UI port. No Next runtime closure to trace or stage, and no `sharp`. The remaining risks are PostgreSQL bootstrap (shared by every option) and protocol-handler deep-link correctness (refresh on `/en/topics/42`).
- **Effort:** UI host **M** (the static-export rework) plus shared backend **M–L**.
- **Website dev build:** `next dev` keeps middleware and real dynamic routing (the desktop-only config sits behind `DOZU_TARGET`). The API runs the same Express app with `DOZU_PROFILE=dev` (local user, PostgreSQL in Docker or locally). The `useRouteParam()` hook works in both because it reads the pathname.

### Option C: Tauri (WebView2) + static export + backend as a sidecar binary + PostgreSQL

```
dozu.exe (Rust; tauri::Builder; single-instance plugin)
 ├─ WebView2 window loads tauri://localhost/... (static export, same UI work as B)
 ├─ sidecar: dozu-backend.exe (Node SEA / pkg-compiled Express) on 127.0.0.1:<port>
 ├─ sidecar: postgres.exe (started by Rust supervisor)
 └─ sidecar (lazy): embedding
```

- **Reused:** the same UI and backend reuse as B.
- **Must change:** everything in B, plus a Rust supervisor (process lifecycle, logs, crash restart). Compile Express into a single executable (Node SEA plus native/optional deps; `puppeteer` needs its own Chrome). **Electron's built-in Chromium for URL→PDF/printToPDF is lost.** WebView2 behaviour differs from Chromium (media, `EventSource` proxying, file APIs).
- **Launch risks:** WebView2 runtime missing or broken on Windows 10 (installers must bootstrap it). Single-executable bundling of a large Express app with dynamic `require`s. A second language and toolchain for one maintainer.
- **Effort:** **L**. Its main advantage (small size) does not matter because there is no size budget.
- **Website dev build:** same as B.

### Option comparison

| | A: Next server | **B: static export** | C: Tauri |
| --- | --- | --- | --- |
| Processes at launch (excluding Chromium internals) | main + Next + backend + PostgreSQL | **main + backend + PostgreSQL** | Rust + backend + PostgreSQL |
| Ports | 2 | **1** | 1 |
| Proven pieces | Next host ✔, PostgreSQL ✔ | PostgreSQL ✔, export ✘ (to prototype) | PostgreSQL ✔ only |
| UI rework | small | medium | medium |
| Owner's UI/backend split | ✔ | ✔ | ✔ |
| Effort (total) | M–L | **M–L** | L |

---

## 4. Seams to introduce (all in `apps/api` unless noted)

Each seam lists its interface, its adapters (two adapters make a real seam; one is hypothetical), and the current code it replaces.

| Seam | Interface (sketch) | Adapters | Replaces / notes |
| --- | --- | --- | --- |
| **Identity** | `currentUser(req): { id; roles }` set by one middleware | `LocalUser` (desktop and dev: seeds one `users` row at boot and returns the same id; adds `admin` role only when `DOZU_PROFILE=dev`), `TestUser` | `middleware/auth.middleware.ts` (`jwt.verify` → `req.currentUser`). 107 `authMiddleware` route uses and 40 `currentUser` reads in 14 files **keep working unchanged** because the middleware still fills `req.currentUser`. Keep the `users` table so foreign keys hold. Delete auth/refresh/register/email/Google OAuth routes. Web: `AuthContext` always resolves the local user; remove the 401→refresh and 402 handling |
| **Launch trust** (replaces auth's security role) | Backend accepts a request only if `Host` is `127.0.0.1:<port>` and `X-Dozu-Launch` matches a per-launch secret (also checked on SSE/socket.io handshake) | `LaunchToken` (desktop), `Off` (dev) | Without this, any local process or web page (CSRF, DNS rebinding) could call an unauthenticated loopback API. The token goes main → backend via env and main → renderer via preload |
| **Storage paths** | `runtimePaths` (already exists) extended with `pgData`, `blobs`, `models`, `backups`, `cache`, `logs` | `DOZU_DATA_DIR` (desktop: `%LOCALAPPDATA%\Dozu`), cwd (dev) | `config/runtimePaths.config.ts` already validates `DOZU_DATA_DIR`. The supervisor owns choosing the directory, including **an ASCII-safe fallback for PostgreSQL if the profile path is non-ASCII** (prototype item) |
| **Blob store** | `put(stream, meta) → BlobRef`, `get(ref)`, `url(ref)` | `LocalFs` under `blobs/`, served by the backend; R2/Cloudinary (website, optional) | `services/uploads/files/upload.file.R2.service.ts`, `libs/cloudinary.lib.ts`, Cloudinary URLs in `next/image` |
| **Job queue** | `JobQueue` (§2) | pg-boss (desktop and dev), in-memory (tests) | `libs/bullmq/*`, `pubSub.generate.ts`, Lambda async path in `generative.service.ts` |
| **Cache** | `Cache` (§2) | LRU+TTL, no-op | `libs/redis/*` key-value uses R6–R8 |
| **AI provider** | `AiProvider { listModels(); complete(req); stream(req): AsyncIterable<Chunk> }` resolved per request from user settings | `OpenAICompatible` (OpenAI, Ollama, LM Studio, OpenRouter, GitHub Models / Copilot-style endpoints via `baseURL`), `Anthropic` (Messages API), test fake | `services/generative/llm/factory/llmStrategy.factory.ts` (only maps `openai`/`google` → `OpenAIService`), the admin `llm_providers/llm_api_keys/llm_models` key pool, rate-limit rotation R6/R7, `services/generative/lambda`. **API keys are stored in the OS keychain**, encrypted with Electron `safeStorage` (DPAPI) in main and handed to the backend at launch or over IPC, never in plain PostgreSQL rows |
| **Embedding / vector index** | `EmbeddingIndex { embed(texts); upsert(docId, chunks); search(query, { k, filter }); remove(docId) }` | Current: HTTP to `services/embedding` (FastAPI, `EMBEDDING_API_URL`) plus pgvector `<=>` (`repositories/embedding/embedding.repo.ts`, `utils/pgvector.ts`). Future: whatever the separate research picks | Also absorbs the IDF term statistics (R11). **Launch must not wait on it**: the sidecar starts lazily, and features degrade with a visible "embedding unavailable" state |
| **Document conversion** | `DocumentConverter { toPdf(input); toText(input) }` and `MediaTranscriber { transcribe(file) }` | LibreOffice (`services/convert/strategies/libreoffice-converter.strategy.ts`, if installed or bundled), Electron `webContents.printToPDF` via a main-process message port (replaces puppeteer in `url-converter.strategy.ts`), whisper local/api (`features/whisper`) | Each is optional at launch; capability probing happens at first use |
| **Optional providers** (hygiene, not a seam) | — | — | Every module that reads env or connects at import (Redis R13, Cloudinary, Unsplash, Google OAuth, AWS clients, `BACKEND_BASE_URL`) must become lazy. **A missing optional key must never stop `listen()`** — this was the archived readiness failure |

Supervisor (Electron main), a deep module with a small interface: `start(): Promise<{ apiBase; launchToken }>`, `stop(): Promise<void>`. Internally, in order:

1. `requestSingleInstanceLock`.
2. Resolve the data dir.
3. initdb on first run, then `pg_ctl start` with file-backed logs (not pipes) and stale-`postmaster.pid` recovery.
4. Wait for `pg_isready`.
5. Fork the backend (`utilityProcess`, port 0). The backend runs migrations, seeds the local user, calls `listen()`, then posts `{ ready, port }`.
6. Open the window.

Any step failing shows a diagnostics window with logs and a "reset/repair" action instead of a silent exit. On quit: drain the backend, then `pg_ctl stop -m fast`.

---

## 5. Recommendation

**Option B**, with PostgreSQL 17 portable and pg-boss behind `JobQueue`: Electron supervisor, static-export UI on `app://`, one Node backend in `utilityProcess`, embedding as a lazy sidecar.

Why:

- The UI is already a client SPA. The Next server adds a process, a port, a module-closure step and SSR crash paths, without carrying any business logic.
- B keeps the owner's split: UI in the renderer, business logic in a backend module reusable by the dev website.
- B shares every backend and DB decision with A, so if the static export proves unworkable, the fallback to A replaces only the `UiHost` adapter.

**Riskiest assumption, prototype first: "portable PostgreSQL launches reliably on a real user's machine".** Every option depends on it, and its failure modes have already appeared (non-ASCII path, pipe hang, stale state). Spike (headless Node script acting as the supervisor, no UI):

1. Use a Windows account whose profile path contains Vietnamese characters (e.g. `C:\Users\Nguyễn\AppData\Local\Dozu`).
2. Run initdb plus start on a random loopback port. Apply a drizzle baseline generated from today's `src/models` (or the 20 migrations from `dozu-api-service/drizzle/`). Seed the local user, then start pg-boss and run one job.
3. `taskkill /F` the postmaster mid-job, restart, and confirm recovery from a stale pid, the job retried and data intact.
4. Run 20 cold launches and record time-to-ready and failures.
5. Run the same script against **PGlite** with the same migrations. If native PostgreSQL needs an ASCII side directory or other hacks that feel fragile, switch the DB adapter to PGlite before writing app code.

Second prototype (UI host): `DOZU_TARGET=desktop next build` with `output: 'export'`, load `app://dozu/en/topics/42` in Electron, refresh it, and navigate client-side to `/en/quiz/42/result/7`. Success means the pages render with the correct ids and the `en`/`vi` switch works. If this fails within a day or two, adopt Option A's proven Next standalone host.
