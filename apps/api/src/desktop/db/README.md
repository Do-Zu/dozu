# Desktop database

PGlite (ADR 0008), opened in-process by `openDesktopDatabase()` and run before the Local Service listens (`startDesktopDatabase()` in `src/index.ts`, desktop mode only). Generate migrations with `pnpm db:generate:desktop`.

## Table accounting: 48 tables, 35 kept, 13 left out on purpose

Checked by listing every `pgTable` in `src/models` and diffing the names against the desktop migrations (`0000_desktop_baseline.sql` has 31 tables, `0001_generation_jobs.sql`, `0002_provider_connections.sql`, `0005_lesson_chat.sql` and `0007_lesson_boards.sql` add one each; `0003_exact_vector_search.sql` changes `embeddings`, `0004_saved_schedule_sessions.sql` changes `schedules`, `0006_quiz_answers.sql` changes `quizzes`, `quiz_result` and `question_result` and `0008_card_introduced_at.sql` changes `item_spaced_repetition_tracking`); `pnpm db:generate:desktop` reports no schema changes. The plan, subscription, feature-usage and payment tables (#75) and the class, class work, class quiz, learning material, teacher request, class streak and comment tables (#74) had no desktop table and no longer have a Website model either: ADR 0001 drops those features and nothing reads or writes them.

| Left out (13) | Why |
|---|---|
| `auth_accounts`, `change_password_requests`, `email_verification_codes`, `roles`, `permissions`, `role_permissions`, `user_roles` | Accounts (ADR 0001) |
| `feedback`, `demo` | Admin feedback and dev scaffolding (feature-inventory D4, D13) |
| `llm_providers`, `llm_models`, `provider_llm_api_keys`, `llm_api_key_model` | Website admin key pool. The Learner brings their own Provider (ADR 0003); their connections are kept in `provider_connections` instead (see below) |

The Website models of `topics`, `points`, `point_transactions`, `streak_events` and `user_achievements` have no `class_id` either (#74), so the desktop schema re-exports them instead of keeping its own copies and every repository reads and writes the same table definition on both. Points are one row per Learner, there is one streak event per day, and the streak itself lives on the `users` row.
`users` keeps the Website's columns on purpose, see the next section.

## Provider Connections

`provider_connections` (migration `0002`) holds the Learner's Provider Connections (ADR 0003): kind, label, address, auth type, chosen model, and which one is the default (a partial unique index allows at most one). It holds no secret, no key hint and no user id: keys and sign-in tokens are kept by the Desktop App's main process in OS-encrypted storage, and the Local Service asks for them over the parent port (ADR 0010). The four `llm_*` tables stay out of the desktop schema. A test fails if any column name matches key, secret, token, password or hint.

## The Learner

The Learner (ADR 0001) is row `user_id = 1` of `users` (`LEARNER_ID` in `src/desktop/learner.ts`), created by `ensureLearner()` right after the database opens, before the Local Service reports ready (on a Postgres connection string, `index.ts` does the same before serving). It is idempotent: later launches leave the row and anything the Learner changed on it alone, and the id sequence is moved past it. Every `user_id` column and repository query is unchanged; they all run for this one id.

The Desktop App and the Website run on this same Local Service and database, so identity does not depend on the mode. `authMiddleware` and `getUserIdFromRequest` always resolve the Learner and ignore any `Authorization` header: no JWT, no `JWT_SECRET`, no roles. `GET` and `PATCH /api/learner` show and edit the Learner. The JWT, refresh-token, role and account code, and the admin route modules, are in `apps/api/archive` (not compiled; see its README). The class, teacher and student code is deleted, not archived (#74).

`users` still has `password_hash`, `role` and `is_verified`. Repositories read it through the Website model (`select()` lists every column), so dropping them here would break queries that must stay unchanged. For the Learner they are inert: no password, role `user`. Removing them belongs with a task that gives the desktop schema its own `users` model and repository imports.

## Generation jobs and the queue

Generation runs as a background job on pg-boss, which keeps its jobs, retries and outputs in its own `pgboss` schema of this same database (created by pg-boss on first start, not by these migrations). `generation_jobs` (migration `0001`) is what the web client reads: job state, result, or the reason it failed. The queue sits behind `libs/queue`'s `JobQueue`; `startDesktopDatabase` attaches it and the job store once the database is open.

A job still running when the Local Service starts was cut off by the previous process (this process is the only owner of the data folder). It is resumed after the retry delay while attempts remain, otherwise marked failed with "The Local Service stopped while this job was running". The LLM call is never inside a transaction (ADR 0008).

## Saved schedule weeks

The schedule is generated from what is due and the Learner's free time. When they save a week they arranged, every session of it becomes a row of `schedules` (`type`, `priority` and `amount_item` added by migration `0004`), replacing what was saved for that week before. `POST /schedule/generate` returns those rows where they were put, with the topic's current name, and adds only what the generator places for a topic and kind of study the saved week does not have. A deleted topic takes its sessions with it. The Website has the same columns in its `schedules` model.

## Lesson chat

`lesson_chat_messages` (migration `0005`) holds the one saved conversation of each lesson: a row per message, `user` or `assistant`, in id order. A question and its reply are inserted together once the reply has arrived (or with what had arrived when the Learner stopped it); a failed reply saves neither. Deleting a topic deletes its conversation.

## Lesson boards

`lesson_boards` (migration `0007`) holds the one unfinished whiteboard of a lesson (docs/lesson-whiteboard.md, "Data and session models"): a unique row per Learner and lesson, deleted with the lesson. `board` is the checked board with its hidden idea and the short text of the empty box; those never leave the Local Service until the Learner has filled the box or asked for the answer. `learner_items` is what the web client saves (items and moved parts, validated on every `PATCH`), and `progress` holds the typed answers with their verdicts, whether the answer was shown, the typed draft and the language the board was made in. `messages`, `step` and `card_id` are for the steps that follow. A row whose `format` is not the one this version writes is discarded when read, never guessed at. The Website has the same table in its models.

## Lesson quiz

A quiz is saved one answer at a time (`POST /quiz/answers`), and migration `0006` added what that needs. `quizzes.type` is the quiz type the Learner chose and `quizzes.client_key` (unique) is the random key the client makes for each quiz, so a repeated first answer finds the quiz instead of making another. The `quiz_result` row is created with the first answer: `questions_count` is the planned number, `correct_answers_count` the number right so far, `time_reviewed` the latest answer, and `finished_at` is set when the last planned question is answered. The number answered is the count of `question_result` rows, whose `user_answer_text` holds a typed answer. The answer, the counts and the question's review date are written in one transaction. The migration marks every earlier result finished at its `time_reviewed`; earlier quizzes have no `type`. The Website has the same columns in its models.

## Daily card limits

"New cards per day" and "Maximum reviews per day" come from the lesson's Anki setting and apply to each lesson. Only a card's latest review is stored, so `introduced_at` (migration `0008`) records when a flashcard was first rated. A day is the Learner's local day. Today's new cards are those introduced today; today's reviews are the other cards reviewed today. `GET /topics/:topicId/flashcards/v2/learning` holds back new and review cards over what is left, most overdue first. Cards being learned or relearned are always served. Cards learned before the column existed have no `introduced_at` and count as learned earlier.

## Vectors

`embeddings` (ADR 0006) keeps the Website's columns plus `embedding_model`, the `modelKey` of the embedder that made the vector (`paraphrase-multilingual-MiniLM-L12-v2@86741b4e/onnx-int8/ort-1.23.2/chunk-128` today), and `embedded_text`, the exact text that was embedded (migration `0003`). A row is one passage of at most 128 tokens; `metadata` says which PDF page or transcript time it came from (#84). `embeddingRepo` (`src/repositories/embedding/embedding.repo.ts`) uses this table on the desktop and the Website's elsewhere, which has neither column.

- **Insert:** 200 rows per statement, all of a source in one transaction, after the texts are embedded (nothing slow runs inside it, ADR 0008).
- **Search:** exact cosine distance within one topic, only against vectors of the query's model, returning each page or time once with its closest passage. There is no HNSW index (migration `0003` drops it): pgvector applies the topic filter to the neighbours an approximate index found, so a small topic could get fewer than k results. A 10,000-vector topic searches in ~12 ms.
- **Model change:** after the database opens, `startBackgroundReembedding` (`src/services/embedding/reembedding.ts`) embeds every vector of another model again from `embedded_text` (cut into passages again, so one row can become several), 64 rows at a time, and is stopped before the database closes. Until a row is redone, search leaves it out. Progress is the rows themselves, so a stopped or failed run carries on at the next launch, and the model is not loaded when nothing is stale.
