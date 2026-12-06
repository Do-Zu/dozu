# Dozu Desktop — Feature Inventory and Scope

Status: inventory (read-only survey of `dev` @ a787a92, 2026-12-06)
Scope: `apps/web` (Next.js), `apps/api` (Express), `services/embedding` (FastAPI)

## Fixed product decisions (input)

- Open source, single person, personal learning. **No accounts** (no sign-up/login, refresh tokens, email verification, password recovery).
- **Drop** all class/teacher/student features, plans/subscriptions/feature gating/payments/revenue (everything unlocked).
- Admin pages are dev-only, not shipped. The user must configure **their own AI provider** (OpenAI, Claude, Copilot, local LLM, ...).
- **Redis removed. Email removed.** Website remains a dev build only.

## Verdict legend

| Verdict | Meaning |
|---|---|
| KEEP | Works once the global "single local user" shim is in place (constant `userId` instead of JWT). No other change. |
| ADAPT | Needs real changes beyond the user shim (Redis, cloud service, LLM, embeddings, binaries, plan gating, UI rework). |
| DROP | Not shipped in the desktop app (code may remain for the web dev build). |

Totals: **8 KEEP / 17 ADAPT / 14 DROP** (39 feature areas), plus 1 NEW user-facing area (AI Provider Settings) that replaces admin LLM pages.

---

## 1. Feature areas

Page paths are relative to `apps/web/src/app/[locale]/`. API paths are mounted under `/api` (see `apps/api/src/routes/api.routes.ts`, `registerRoute(...)`). There are **85 `page.tsx` files** and **~45 registered API route modules**.

### 1.1 KEEP

| # | Area | Pages | Main API endpoints / modules | Reason |
|---|---|---|---|---|
| K1 | Packages (topic folders/tree) | (in `home`, `topics/components/ui/ListPackage.tsx`, side bar) | `/package` (GET, POST `/new`, PUT, DELETE, `/topics/unassigned`, `/topic-package`, `/topic/modify`, `/topic/remove`) — `routes/package`, `services/package`, `models/package/package.model.ts` | Pure CRUD scoped by `userId`; no external deps. |
| K2 | Flashcards (CRUD, star, mindmap-node batch) | `mindmap/add-flashcard`, `mindmap/nodes/[id]/flashcard`, topic workspace tabs | `/flashcards` (`GET /`, `POST /batch/changes`, `POST /batch/node`, `PATCH /:id/toggle-star`), `/topics/:topicId/flashcards`, `/topics/:topicId/flashcards/v2` (POST/PATCH/DELETE) | DB-only. Exception: `POST /flashcards/search-images` uses Unsplash (see A-sub in 3.5) — make optional. |
| K3 | Flashcard learning / spaced repetition | topic workspace `components/flashcard/learning/*`, `flashcards/learning/*` (components, no page) | `GET /topics/:topicId/flashcards/v2/learning`, `/backlog/*` (count/add/reserve/commit/release/clear), `services/spaced-repetition-system/superMemo.service.ts`, web `services/anki/*` (Anki-style scheduler: learning/review/relearning/fuzz) | Scheduler runs client-side plus DB tracking (`item_spaced_repetition_tracking`, `flashcard_backlog_items`). No Redis. |
| K4 | Anki settings (SRS parameters) | `topics/[topicId]/settings/anki` | `/anki_settings` (GET, `/default`, POST, PATCH/DELETE `/:settingId`), `user_topic_settings` | Per-user SRS config. Note: **there is no `.apkg` Anki import** anywhere in the repo — "Anki" means the Anki-style scheduler + settings. |
| K5 | Questions and Quiz (personal) | `quiz/[topicId]/doing`, `quiz/[topicId]/history`, `quiz/[topicId]/history/[quizResultId]`, `quiz/[topicId]/result/[quizResultId]`, `quiz/local`, `question/edit/[topicId]` | `/questions` (GET, `/batch`, `/health`), `/quiz` (`/statistics`, `/generate`, `/submit`, `/create`, `/recommend`, `/history`, `/history/:id`, `/:quizId`) | DB-only; quiz "generate" assembles from stored questions (not LLM). `quiz/local` is localStorage-only. |
| K6 | Games | `games/brain-chase`, `games/memory-match` | none of their own (consume topic flashcards/questions) | Client-side games. |
| K7 | Progress / Stats / Tracking | `progress`, `stats` | `/progress/*` (`/overview`, `/dashboard`, `/daily-study`, `/learning-methods`, `/weekly-comparison`, `/completed-topics`, `/learning-tracking`, CRUD), `/tracking/current-learning`, `/topics/:topicId/tracking/statistic` | DB aggregates per user. `stats` page is a thin wrapper of `LearningProgress` (debug components already commented out) — could be merged into `progress`. |
| K8 | Pomodoro timer | `components/pomodoro/Pomodoro.tsx` (global widget), `stores/features/pomodoro` | none (IndexedDB for ambient audio) | Fully client-side. |

### 1.2 ADAPT

| # | Area | Pages | Main API endpoints / modules | What must change |
|---|---|---|---|---|
| A1 | App shell / routing | `page.tsx` (root), `components/side-bar/SideBar.tsx`, `components/toolbar/Navbar.tsx`, `AuthButton.tsx`, `layout.tsx` | — | Root page redirects by `isAuthenticated` / `useRoleChecker` (teacher/admin) / `learningMode` (`stores/features/class-based-learning/learningModeSlice`). Remove auth, roles, class mode, upgrade-plan modal (`components/upgrade-plan/UpgradePlanModal.tsx`, `stores/features/subscription/*`), feedback link; land directly on `home`. `layout.tsx` references Google/subscription. |
| A2 | Home dashboard | `home` | `/tracking/current-learning`, `/package`, `/upload/*`, `/convert/*`, `/images`, `/input-set` (via `home/components/actions/*`) | Uses `useAuthStorage`, learning-mode slice; upload modal depends on A6/A7 (R2 upload, convert). |
| A3 | Onboarding | `onboarding` | `POST /onboarding/onboarding-result` (authMiddleware) | Writes preferences onto `users` row → write to the single local profile row; drop "welcome/login" chaining; first-run wizard trigger instead of `isNewUser` from JWT. |
| A4 | Topics workspace + notes | `topics/[topicId]/(topic)`, `topics/components/*` | `/topics` (GET, GET `/:id`, POST, PUT, DELETE), `/topics/:id/notes`, `PUT /topics/:id/note` | **Plan gating**: `subscriptionMiddleware.handleSubscription` on `POST /topics` (`routes/topic/topic.routes.ts:41`). **Cloudinary** topic image (`controllers/topic/topic.controller.ts:9`). `verifyUserCanAccessTopic` checks owner/class membership — simplify. `topics.class_id` FK to `classes`. |
| A5 | Content sources (input sets / resources) | topic workspace `service/learningMaterial.service.ts`, `generate/*`, `mindmap/context/MindMapContext.tsx` | `/input-set` (`GET /document/:topicId`, `POST /resources`), `services/inputSet/inputSet.service.ts` | Pulls YouTube transcripts / files / URLs (A7/A8) into `input_set`; userId-scoped. |
| A6 | Uploads and images | (home upload modal, generate import panel, welcome/suggest content images) | `/upload/*` (`/single`, `/multiple`, `/:fileId`, `/:fileId/download`, `/:fileId/text`, `/presigned-url`, `/r2/:fileKey[/download\|/presigned-download]`, `/file/single/complete`, `/cleanup`, `/stats`), `/images` (POST) | **Cloudflare R2 / S3** (`services/uploads/files/upload.file.R2.service.ts`, `@aws-sdk/client-s3`, presigned URLs) → local disk only (`upload.file.service.ts` already has multer disk storage + `UPLOAD_DIR`). **Cloudinary** (`libs/cloudinary.lib.ts`; used by `controllers/image`, `controllers/topic`, `controllers/mindmap`, default avatar URL in `models/user.model.ts`) → local files. |
| A7 | File conversion | `generate/components/import/components/FileTab.tsx`, `generate/hooks/useUrlToPdfConverter.ts`, `mindmap/components/buttons/ExportToCSVButton.tsx` | `/convert/file`, `/convert/url` — `services/convert/strategies/libreoffice-converter.strategy.ts` (**Gotenberg** via `GOTENBERG_URL`), `url-converter.strategy.ts` (**Puppeteer**) | Gotenberg is a Docker LibreOffice service → bundle LibreOffice/soffice, or drop Office→PDF. Puppeteer downloads Chromium → reuse Electron's Chromium (`webContents.printToPDF`) or `puppeteer-core` with Electron. |
| A8 | YouTube transcripts | `generate/components/import/components/TextUrlContentTab.tsx`, `generate/detail-extract/*` | `/youtube/v3/transcript`, `/content/youtube/transcript`, `services/youtube/youtube.service.ts` (**youtubei.js**), `services/youtube/youtube.taciq.service.ts` (**Tactiq** third-party API, `TACTIQ_FIREBASE_APP_CHECK_TOKEN`), `services/transcript`, Python `services/embedding/.../youtube/*` | Remove Tactiq (third-party token). Keep youtubei.js (network, fragile to YouTube changes). Online-only feature. |
| A9 | Media transcription (audio/video) | topic workspace `service/mediaTranscription.service.ts`, home `MediaModal.tsx` | `/v1/media-transcription` — `features/media-transcription/*`, `features/whisper/api/whisper.service.ts` (`WHISPER_API_URL`), `features/whisper/local/whisper.service.ts` (`exec` whisper CLI + model) | Choose local whisper.cpp binary + model (size), or user-provided transcription API key through provider settings. |
| A10 | AI generation pipeline | `generate`, `generate/*` hooks; used by mindmap/flashcard/quiz/feynman creation | `/generate/v3/text/llm` (**plan gated**, `routes/generate/v3/generate.routes.ts:14`), `/generate/v3/text/llm/status`, `/generate/v3/llm/stream`, `/generate/v1/status/:jobId`, `/generate/v1/progress/:jobId`, `/event/generate/job/:jobId` (SSE, in-memory `services/sse/sse.service.ts`) | **BullMQ + Redis** worker/queue/result cache (`services/generative/v3/generative.service.ts:1,7,85,146,206,325,337,514,559,562,601`; `services/generative/pub-sub/pubSub.generate.ts`; `libs/bullmq/bullmq.ts`). **AWS Lambda** offload (`services/generative/lambda/lambda.service.ts`, `libs/aws/lambda/generate/handler.ts`). **Redis rate limiting** per key/model (`services/generative/llm/core/baseLLM.abstract.ts:2,207,226-237,327,337,498`; `rateLimitManager.ts:1,93,115,140,164`). Replace with in-process job runner + PostgreSQL job state (per prior runtime ADR), drop Lambda, drop gating. Prompt types: `utils/prompt.ts` (FLASH_CARD, MULTIPLE_CHOICE, TRUE_FALSE, FILL_BANK, MIND_MAP, QUIZ, FEYNMAN_QUESTION, FEYNMAN_REVIEW, SHORT_SUMMARY, MULTI_NODE_FLASHCARD). |
| A11 | **AI provider configuration (needs user-facing replacement)** | today: `admin/llm-providers`, `admin/llm-models`, `admin/llm-api-keys`, `admin/llm-api-key-models` (admin-only) | `/admin/llm-providers`, `/admin/llm-models`, `/admin/llm-api-keys`, `/admin/llm-api-key-models`; consumer `repositories/generate/llm/llm.repo.ts` → `baseLLM.abstract.ts` | **NEW user Settings → AI Providers page required.** Only `openai` strategy is implemented (`llm/strategies/providers/openai/openai.service.ts`, OpenAI SDK with `baseURL` → works for OpenAI-compatible endpoints: Ollama, LM Studio, OpenRouter); `google` is an empty TODO (`gooogle-studio.service.ts`); factory `llm/factory/llmStrategy.factory.ts` throws on others. Need Anthropic (Claude) and Copilot strategies, "test connection", model listing. Keys stored **plaintext** (`provider_llm_api_keys.key_value`) → use Electron `safeStorage`/DPAPI. Relies on `response_format: json_object` (openai.service.ts:212) — many local models don't support it; needs a JSON-repair/fallback path. Free/paid key types, per-day limits, multi-key rotation are SaaS concepts → simplify. |
| A12 | Mindmap | `mindmap/[topicId]`, `mindmap/view/[topicId]`, `mindmap/nodes/[id]`, `mindmap/nodes/[id]/flashcard`, `mindmap/add-flashcard` | `/mindmap/:topicId` (GET/POST/DELETE), `/mindmap/:topicId/nodes`, `/nodes/:nodeId/children`, `/mindmap/nodes/:nodeId[/progress]`, `services/generative/v3/mindmap.generate.service.ts` | AI generation via A10/A11; Cloudinary image upload (`controllers/mindmap/mindmap.controller.ts:23`); remove `POST /mindmap/uploadImageTESTINGDELETELATER`. |
| A13 | Feynman technique | `feynman/[topicId]` | `/feynman/session`, `/session/retrieval`, `/submit/review`, `/modify`; LLM via generate prompts `FEYNMAN_QUESTION`/`FEYNMAN_REVIEW` | Session storage is fine; question/review require LLM (A10/A11). Gamification panel (`components/feynman/LeftMissionPanel.tsx`). |
| A14 | Schedule / study planner | `schedule`, `setting/schedule-setup`, topic `components/schedule/ScheduleDialog.tsx` | `/schedule` (GET, `/generate`, `/batch/session`, `/preference` GET/POST) | **Redis cache** in `services/schedule/schedule.service.ts:15,133,147,180` → drop cache or in-memory. Uses `users.free_time/busy_time` columns. |
| A15 | Gamification (streak, points, achievements) | `components/gamification/GamificationDashboard.tsx`, quiz/feynman hooks | `/gamification/streak` (`/stats`, `/update`, `/buy-freeze`, `/gift-freeze` admin), `/gamification/points` (GET, `/user/:userId`, `/summary`, `/history`, `/spend`, `/award/*`) | Drop `gift-freeze` (admin) and `/user/:userId` (teacher view), drop `class_streaks`. Streak state lives on `users` columns. Otherwise DB-only. |
| A16 | Profile and settings | `profile`, `setting/profile` | `/profile` (GET, PUT, DELETE, `/:userId`, `/password`, `/notifications`, `/privacy`), `GET /auth/profile` | Remove delete-account, password, privacy/public profile, `/:userId` (teacher), email notification settings. Keep display name, learning prefs, difficulty, study time. Avatar → local file (default is a Cloudinary URL). Add app settings (data folder, AI providers A11, language). |
| A17 | Semantic search / embeddings | topic workspace `service/embedding.service.ts` | `/v1/embedding` (POST, `/query`) → `services/embedding/v1/api/api.ts` (`EMBEDDING_API_URL`) → Python FastAPI (`/single/text/embedding`, `/segments/embedding`, `/embedding/compare`, `/page/embedding`, youtube `/segments*`); `repositories/embedding/embedding.repo.ts:113-148` (pgvector `<=>`) | Bundle Python service (packaging already in `services/embedding/packaging/`, ONNX vs torch locks) and require **pgvector** in the embedded PostgreSQL (`embeddings.embedding vector(384)`). `/v1/embedding` routes have **no authMiddleware**. `utils/embedding/embeddingGenerator.ts` (Redis word frequency) is dead code — delete. |

### 1.3 DROP

| # | Area | Pages | Main API endpoints / modules | Reason |
|---|---|---|---|---|
| D1 | Auth and accounts | `auth/login`, `auth/register`, `auth/verifyEmail`, `auth/forgotPassword`, `auth/changePassword`, `auth/changePasswordEmailSent`, `auth/testBackEnd` | `/auth/*` (register, login, logout, refresh-token, verify-email, profile, google, send-change-password-link, change-password, testing); `libs/googleOAuth2Client.ts`; `libs/email.lib.ts`; web `api/axios.ts` refresh interceptor, `contexts/auth/AuthContext.tsx`, `hoc/withAuth.tsx`, `auth/login/utils/googleAuth.ts` | No accounts. Google OAuth and email removed. |
| D2 | Marketing / landing | `welcome`, `about`, `blogs` (stub "Blog Page") | `/images` used by welcome | Not relevant to a local app (optionally an About dialog). |
| D3 | Notifications | (profile notification settings) | `/notifications/*` (all `/user/:userId/...`, `/admin/*`), `services/notification/*` (node-cron scheduler — init already commented out in `index.ts`), `libs/websocket/notification.websocket.ts` (Redis-backed) | Redis + email + multi-user sockets. Later: replace with native Windows notifications from Electron main. |
| D4 | Feedback | `components/feedback/FeedbackDialog.tsx` | `/feedback/submit`, `/admin/feedback/*` | Goes to admin console; replace with "Report issue" link to the OSS repo. |
| D5 | Recommendation engine | — | `/recommendation` (router has no endpoints), `services/recommendation/*`, `libs/redis/recommendation/redisRecommendation.ts` | Dead / Redis-backed. |
| D6 | Class-based learning (student) | `class-based`, `class-based/[id]`, `class-based/[id]/topics/[topicId]`, `class-based/[id]/mindmap/[topicId]`, `class-based/[id]/assignments/[assignmentId]/details`, `class-based/[id]/learning-material/[learningMaterialId]/details`, `class-based/[id]/class-quiz/[classQuizId]/{start,submit,history}` | `/classes/*` (student, topics comments, classwork, assignments, learning-material), `/enrollments`, `/class_feeds`, `/assignments/:id/submissions`, `/learning-material`, `/student/class-quiz/*`, `features/assignment*` | Class features dropped. |
| D7 | Teacher | all 16 pages under `teacher/` (`teacher/home`, `teacher/class-based/[id]/{,students,topics/[topicId],mindmap/[topicId],generate,assignments,assignments/[id]/{details,edit},class-quiz,class-quiz/[id]/edit,learning-material,learning-material/[id]{,/details,/edit},activities/[activityId]}`) | `/classes/teacher/*`, `/teacher/class-quiz/*`, `/quiz-class/*` | Class features dropped. |
| D8 | Teacher request | `request-teacher`, `request-teacher/reapply`, `admin/teacher-requests`, `admin/teacher-requests/pending` | `/teacher-requests/*` | Roles dropped. |
| D9 | Live class quiz activities | `activities/join/[activityId]`, `tests/class/comment` | `libs/websocket/quizActivity.websocket.ts`, `libs/websocket/socket.io.ts`, `utils/quiz/classQuizScheduler.job.ts` (started in `index.ts`) | Multi-user realtime; class-only. |
| D10 | Comments | `components/comments/*` | `/comments/*`, class topic / assignment / learning-material comment routers | Only used by class features. |
| D11 | Plans, subscriptions, payments | `payment`, `admin/plans`, `admin/plans/[planId]/features`, `admin/features`, `admin/subscriptions`, `admin/subscriptions/list`, `admin/payments`, `admin/revenue` | `/subscription/*` (plans, current-plan, change, cancel, feature-usage check/record), `/payment/*` (PayOS webhook, register, history), `/admin/subscription/*`, `/admin/payments/*`, `/admin/revenue/*`; `middleware/subscription/*` | Everything unlocked. |
| D12 | Admin console (non-LLM) | `admin`, `admin/stats`, `admin/users`, `admin/users/[id]/oauth`, `admin/feedback` | `/admin/users/*`, `/admin/feedback/*` | Dev-only; not shipped. (LLM admin pages → A11.) |
| D13 | Dev/test scaffolding | `auth/testBackEnd`, `tests/class/comment` | `/demo` (no auth), `/auth/testing`, `/mindmap/uploadImageTESTINGDELETELATER` | Test code. |
| D14 | SaaS ops infra | — | `config/middlewares/rate-limit.config.ts`, helmet/CORS/trust-proxy for public hosting, `libs/aws/lambda/*`, Jenkinsfile/Docker | Not needed for a localhost-bound sidecar (keep CORS restricted to the app origin). |

---

## 2. Page → area index (all 85 pages)

| Area | Count | Pages |
|---|---|---|
| Root / shell (A1) | 1 | `page.tsx` |
| Home (A2) | 1 | `home` |
| Onboarding (A3) | 1 | `onboarding` |
| Topics (A4/K4) | 2 | `topics/[topicId]/(topic)`, `topics/[topicId]/settings/anki` |
| Generate (A10) | 1 | `generate` |
| Mindmap (A12) | 5 | `mindmap/[topicId]`, `mindmap/view/[topicId]`, `mindmap/nodes/[id]`, `mindmap/nodes/[id]/flashcard`, `mindmap/add-flashcard` |
| Quiz/Questions (K5) | 6 | `quiz/[topicId]/doing`, `quiz/[topicId]/history`, `quiz/[topicId]/history/[quizResultId]`, `quiz/[topicId]/result/[quizResultId]`, `quiz/local`, `question/edit/[topicId]` |
| Feynman (A13) | 1 | `feynman/[topicId]` |
| Games (K6) | 2 | `games/brain-chase`, `games/memory-match` |
| Schedule (A14) | 2 | `schedule`, `setting/schedule-setup` |
| Progress (K7) | 2 | `progress`, `stats` |
| Profile (A16) | 2 | `profile`, `setting/profile` |
| Auth (D1) | 7 | `auth/*` |
| Landing (D2) | 3 | `welcome`, `about`, `blogs` |
| Payment (D11) | 1 | `payment` |
| Admin (D8/D11/D12/A11) | 19 | `admin/**` (4 of them are LLM pages → replaced by A11) |
| Class student (D6) | 9 | `class-based/**` |
| Teacher (D7) | 16 | `teacher/**` |
| Teacher request (D8) | 2 | `request-teacher`, `request-teacher/reapply` |
| Class activities/tests (D9) | 2 | `activities/join/[activityId]`, `tests/class/comment` |

Shipped in desktop: **26 pages** (+1 new AI-provider settings page). Dropped: **59 pages**.

---

## 3. Cross-cutting dependencies

### 3.1 User identity (JWT) — pervasiveness

| Layer | Evidence | Count |
|---|---|---|
| Auth middleware | `middleware/auth.middleware.ts` — `authMiddleware` verifies `Bearer` JWT (`JWT_SECRET`), sets `req.currentUser`; also `validateStudent/Teacher/Admin` (DB roles via `getUserRolesFromRequest`), `authMiddlewareIfHeadersPresent` | used in **52 route files** |
| Identity helper | `utils/auth/authHelpers.utils.ts` `getUserIdFromRequest(req)` | **146 call sites** (33 in class-based, 15 gamification, 9 package, 8 anki-setting, 7 flashcard, 7 backlog, ...) |
| Direct `req.currentUser` | 15× `currentUser?.userId`, plus `.email/.username/.role/.fullName` | 14 files (auth, feedback, points, streak, profile, schedule, subscription, tracking, upload controllers, classInvite middleware) |
| Repositories filtering by `userId` | 30 of 46 repository files | — |
| Schema | **38 of 72 tables** FK `users.user_id` (mostly `onDelete: cascade`) | see §4 |
| Web | `hoc/withAuth.tsx` + `useAuth` in **41 page/component files**; token in `localStorage('user')`, refresh via `/auth/refresh-token` (`api/axios.ts:41,83`); `jwt-decode`; `useRoleChecker` drives routing | — |

Recommendation: **keep the `user_id` columns** and seed exactly one local user row on first run. Replace `authMiddleware` with a shim that sets `req.currentUser = { userId: LOCAL_USER_ID }` (keeps all 146 call sites and 30 repos untouched). Delete role checks and the web auth/refresh layer; `withAuth` becomes a no-op. Ripping `userId` out of the schema is not worth it for v1.

### 3.2 Plan / feature gating

| Location | Notes |
|---|---|
| `middleware/subscription/subscript.middleware.ts` (+ `validators/featureLimit.validator.ts` → `services/subscription/usage/featureUsage.service.ts`, Redis) | Applied at `routes/topic/topic.routes.ts:41` (POST `/topics`) and `routes/generate/v3/generate.routes.ts:14` (POST `/generate/v3/text/llm`). Remove both usages. |
| Web | `components/upgrade-plan/UpgradePlanModal.tsx`, `stores/features/subscription/*` (`useUpgradePlanModal`), `utils/auth/subscription.ts`, `services/features/feature.service.ts`, `contexts/auth/AuthContext.tsx`, `app/[locale]/layout.tsx`, `payment/hooks/usePayment.ts`, SideBar/Navbar | Remove; treat all features as enabled. |

### 3.3 Redis / BullMQ / ioredis consumers

Libraries: `libs/redis/*` (`redis.connect.ts`, `redis.instances.ts`, `default/redisDefault.ts`, `pub-sub/redisPubsub.connect.ts`, `recommendation/redisRecommendation.ts`, `wordFrequency/redisWordFrequency.ts`), `libs/bullmq/bullmq.ts` (Queue/Worker/QueueEvents on the pub-sub connection). Env: `REDIS_*`, `REDIS_PUBSUB_*`, `REDIS_RECOMMENDATION_*`.

| Consumer (file:line) | Use | Disposition |
|---|---|---|
| `services/generative/v3/generative.service.ts:1,7` (Worker import, redis), `:85` createWorker, `:146,206` set result, `:325,562,601` get cached result, `:337,559` getJob, `:514` addJob | Generation queue + result cache | Replace (in-process runner + PG job table) — A10 |
| `services/generative/pub-sub/pubSub.generate.ts:1,5` | `PubSubGenerateManager extends BullMQService` | Replace |
| `services/generative/llm/core/baseLLM.abstract.ts:2,207,226,234,237,327,337,498` | Per-minute/day request counters per key/model | Replace with in-memory limiter or drop |
| `services/generative/llm/core/rateLimitManager.ts:1,93,115,140,164` | Provider 429 cooldown | In-memory |
| `services/schedule/schedule.service.ts:15,133,147,180` | Schedule cache | Drop cache — A14 |
| `services/subscription/usage/featureUsage.service.ts:2`, `featureRecovery.service.ts:2` | Plan usage counters | Delete (D11) |
| `libs/websocket/notification.websocket.ts:4,105-215` | User→socket map | Delete (D3) |
| `utils/embedding/embeddingGenerator.ts:2,36,37` | TF-IDF word frequency | Dead code; delete |
| `libs/aws/lambda/generate/handler.ts:4,5,42,70` | Lambda pushes results into BullMQ | Delete |
| `libs/redis/recommendation/redisRecommendation.ts` (via `redis.connect.ts`) | Recommendations | Delete (D5) |
| `middleware/subscription/__test__/subscript.middleware.test.ts:77` | stray `isEmpty` import from bullmq | Delete with D11 |

Package deps to remove from `apps/api/package.json`: `ioredis`, `bullmq` (+ `@aws-sdk/client-lambda`, `aws-lambda`).

### 3.4 Email

| File | Use |
|---|---|
| `libs/email.lib.ts` | `assertEmailSendingAvailable` |
| `services/auth.service.ts:3` | verification / password-reset emails (D1) |
| `services/class-based-learning/classInvite.service.ts:5` | class invites (D6) |
| `services/notification/notification.service.ts:65,351`, `notification.email.templates.ts` | reminder emails (D3) |

All consumers are in dropped areas → delete `email.lib.ts` with them.

### 3.5 External / cloud services

| Service | Where | Env | Disposition |
|---|---|---|---|
| Cloudflare R2 (S3 API) | `services/uploads/files/upload.file.R2.service.ts`, `/upload/r2/*`, `/upload/presigned-url` | `CLOUDFLARE_R2_*` | Replace with local disk (`DOZU_DATA_DIR`, `config/runtimePaths.config.ts`) |
| Cloudinary | `libs/cloudinary.lib.ts`; `controllers/{image,topic,mindmap,class-based-learning/class,classTopic}.controller.ts`; default avatar in `models/user.model.ts` | `CLOUDINARY_*` | Replace with local files served by API |
| AWS Lambda | `services/generative/lambda/lambda.service.ts`, `libs/aws/lambda/generate/handler.ts` | `ACCESS_KEY_ID_AWS`, `SECRET_ACCESS_KEY_AWS`, `AWS_REGION` | Delete |
| Google OAuth | `libs/googleOAuth2Client.ts`, web `auth/login/utils/googleAuth.ts` | `GOOGLE_CLIENT_*` | Delete |
| PayOS | `routes/payment/payment.routes.ts` | — | Delete |
| Unsplash | `libs/unsplash.lib.ts`, `services/flashcard/{,v2/}flashcard.service.ts`, `POST /flashcards/search-images` | `UNSPLASH_ACCESS_KEY` | Optional: user supplies own key, else hide feature |
| YouTube (youtubei.js) | `services/youtube/youtube.service.ts`, `services/transcript` | — | Keep (online-only) |
| Tactiq transcript API | `services/youtube/youtube.taciq.service.ts` | `TACTIQ_FIREBASE_APP_CHECK_TOKEN` | Delete |
| Gotenberg (LibreOffice) | `services/convert/strategies/libreoffice-converter.strategy.ts` | `GOTENBERG_URL` | Bundle LibreOffice or drop Office→PDF |
| Puppeteer (Chromium) | `services/convert/strategies/url-converter.strategy.ts`, `services/convert/config/convert.config.ts` | — | Use Electron Chromium / `puppeteer-core` |
| Whisper | `features/whisper/api/*` (`WHISPER_API_URL`), `features/whisper/local/*` (CLI via `exec`) | `WHISPER_API_URL` | Bundle whisper.cpp + model or BYO API |
| LLM providers | `services/generative/llm/*` (OpenAI SDK only) | keys in DB | A11 |
| Embedding service | `services/embedding/v1/api/api.ts` → Python FastAPI | `EMBEDDING_API_URL` | Bundle (A17) |
| pgvector | `models/embedding/embedding.model.ts:29`, `utils/pgvector.ts`, `repositories/embedding/embedding.repo.ts` | `DATABASE_URL` | Embedded PG must ship pgvector |
| WebSockets (socket.io) | `libs/websocket/*`, initialised in `index.ts` | — | Drop (only notifications + class quiz) |
| node-cron | `services/notification/notification.scheduler.ts` (init commented out), `utils/quiz/classQuizScheduler.job.ts` (started in `index.ts`) | — | Drop |

---

## 4. Database tables (72 Drizzle tables in `apps/api/src/models`)

"User FK" = has a column referencing `users.user_id`.

| Table | Model file | User FK | Status |
|---|---|---|---|
| users | `user.model.ts` | — | **ADAPT** — single local row; `password_hash`, `email` (unique NOT NULL), `role`, `is_verified`, `is_active`, privacy/notification/public-profile columns become dead |
| auth_accounts | `auth/authAccount.model.ts` | yes | DEAD |
| change_password_requests | `auth/changePasswordRequest.model.ts` | yes | DEAD |
| email_verification_codes | `auth/emailVerificationCode.model.ts` | yes | DEAD |
| roles, permissions, role_permissions | `auth/role.model.ts`, `auth/permission.model.ts`, `auth/rolePermission.model.ts` | — | DEAD |
| user_roles | `auth/userRole.model.ts` | yes | DEAD |
| topics | `topic/topic.model.ts` | yes | KEEP (`class_id` FK → `classes` becomes dead; drop column or keep NULL) |
| user_topic_settings | `topic/userTopicSetting.model.ts` | yes | KEEP |
| anki_settings | `anki-setting/ankiSetting.model.ts` | yes | KEEP |
| packages | `package/package.model.ts` | yes | KEEP |
| notes | `note/note.model.ts` | yes | KEEP |
| input_set | `inputSet.model.ts` | yes | KEEP |
| mindmaps | `mindmap/mindmap.model.ts` | — | KEEP |
| flashcards | `flashcard.model.ts` | — | KEEP |
| flashcard_backlog_items | `flashcardBacklog.model.ts` | yes | KEEP |
| item_spaced_repetition_tracking | `tracking/itemSpacedRepetitionTracking.model.ts` | yes | KEEP |
| task_progress | `tracking/taskProgress.model.ts` | — (→ study_slots) | KEEP schema; currently unreferenced outside models |
| questions, question_in_quiz, quizzes | `quiz/question.model.ts`, `quiz/questionInQuiz.model.ts`, `quiz/quiz.model.ts` | — | KEEP |
| quiz_result, question_result | `quiz/quizResult.model.ts`, `quiz/questionResult.model.ts` | yes | KEEP |
| feynman_sessions | `feynman/feynman.model.ts` | — | KEEP |
| embeddings | `embedding/embedding.model.ts` | — | KEEP (needs pgvector) |
| progress | `progress/progress.model.ts` | yes | KEEP |
| daily_study_records | `progress/dailyStudy.model.ts` | yes | KEEP |
| learning_methods | `learningMethod.model.ts` | yes (set null) | KEEP |
| schedules, study_slots, study_slots_learning_methods | `schedule/schedule.model.ts`, `schedule/studySlot.model.ts`, `studySlotLearningMethod.model.ts` | — | KEEP |
| reminders | `schedule/reminder.model.ts` | yes | DORMANT (unreferenced outside models; candidate for OS notifications) |
| points, point_transactions | `gamification/points.model.ts` | yes | KEEP |
| streak_events | `gamification/streak-events.model.ts` | yes | KEEP |
| achievements, user_achievements | `gamification/achievement.model.ts` | yes | KEEP |
| class_streaks | `gamification/class-streaks.model.ts` | yes | DEAD |
| llm_providers, llm_models, provider_llm_api_keys, llm_api_key_model | `llmIntegrate.model.ts` | — | **ADAPT** — becomes user AI-provider settings (encrypt `key_value`; free/paid `key_type`, per-day limits optional) |
| classes, class_enrollments, class_feeds, class_invites, class_topic_comments | `class-based-learning/*.model.ts` | yes (most) | DEAD |
| assignments, assignment_attachments, assignment_comments, assignment_submissions, assignment_submission_attachments | `class-based-learning/assignment/*` | yes (some) | DEAD |
| class_quizzes, class_quiz_versions, class_quiz_drafts, class_quiz_attempts, class_quiz_attempt_answers | `class-based-learning/quiz-class/*` | yes (some) | DEAD |
| learning_materials, attachment_in_learning_material, learning_material_comments | `learning-material/*` | — | DEAD (class-tied; personal resources live in `input_set`) |
| attachment | `attachment.model.ts` | — | DEAD (only used by assignment/learning-material attachments) |
| comments | `comment/comment.model.ts` | yes | DEAD |
| teacher_requests | `teacher-request/teacherRequest.model.ts` | yes | DEAD |
| plans, features, plan_features | `subscription/*` | — | DEAD |
| user_subscriptions, user_feature_usage | `subscription/*` | yes | DEAD |
| transactions | `payment/transaction.model.ts` | yes | DEAD |
| feedback | `feedback/feedback.model.ts` | yes | DEAD |
| demo | `demo.model.ts` | — | DEAD |

Summary: **~41 tables survive** (incl. `users` and 4 LLM tables), **~31 become dead**. Of the survivors, **18 carry a `user_id` FK** (topics, user_topic_settings, anki_settings, packages, notes, input_set, flashcard_backlog_items, item_spaced_repetition_tracking, quiz_result, question_result, progress, daily_study_records, learning_methods, reminders, points, point_transactions, streak_events, user_achievements). Dead tables also include FK targets of survivors only via `topics.class_id` — that column must be handled before dropping `classes`. Migrations: `apps/api/drizzle.config.ts`.

---

## 5. Riskiest ADAPT items (ranked)

1. **A10 AI generation pipeline** — BullMQ worker + Redis result cache + Lambda offload + Redis rate limiting are intertwined in `generative.service.ts` / `baseLLM.abstract.ts`; needs an in-process runner with PG job state while keeping SSE/status semantics the web client expects.
2. **A11 AI provider settings** — only an OpenAI-compatible strategy exists (Google is a stub); Claude and Copilot need new strategies; `json_object` response format breaks on many local models; keys are plaintext; new user-facing UI required.
3. **A17 Embeddings** — shipping the Python FastAPI service (torch/ONNX) and pgvector inside an embedded PostgreSQL on Windows.
4. **A7/A9 Conversion and transcription binaries** — Gotenberg (LibreOffice), Puppeteer Chromium, whisper CLI + model: installer size and Windows binary sourcing.
5. **Identity removal (3.1)** — 146 `getUserIdFromRequest` call sites, 52 auth-guarded route files, 38 user-FK tables, 41 web files using `withAuth/useAuth`, role-based routing; mitigated by a seeded local user + middleware shim.
