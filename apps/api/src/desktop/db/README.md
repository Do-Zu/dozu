# Desktop database

PGlite (ADR 0008), opened in-process by `openDesktopDatabase()` and run before the Local Service listens (`startDesktopDatabase()` in `src/index.ts`, desktop mode only). Generate migrations with `pnpm db:generate:desktop`.

## Table accounting: 67 Website tables, 32 kept, 35 left out on purpose

Checked by generating the full `src/models` schema and diffing table names against the desktop migrations (`0000_desktop_baseline.sql` has 31 tables, `0001_generation_jobs.sql` adds one). The plan, subscription, feature-usage and payment tables (`plans`, `features`, `plan_features`, `user_subscriptions`, `user_feature_usage`, `transactions`) had no desktop table and no longer have a Website model either: ADR 0001 drops plans, subscriptions, feature gating and payments, and nothing gates a route any more.

| Left out (35) | Why |
|---|---|
| `classes`, `class_enrollments`, `class_feeds`, `class_invites`, `class_topic_comments`, `class_streaks` | Classes (ADR 0001) |
| `assignments`, `assignment_attachments`, `assignment_comments`, `assignment_submissions`, `assignment_submission_attachments` | Class work (ADR 0001) |
| `class_quizzes`, `class_quiz_versions`, `class_quiz_drafts`, `class_quiz_attempts`, `class_quiz_attempt_answers` | Class quizzes (ADR 0001) |
| `learning_materials`, `attachment_in_learning_material`, `learning_material_comments`, `attachment`, `comments` | Class-only content (ADR 0001) |
| `teacher_requests` | Roles (ADR 0001) |
| `auth_accounts`, `change_password_requests`, `email_verification_codes`, `roles`, `permissions`, `role_permissions`, `user_roles` | Accounts (ADR 0001) |
| `feedback`, `demo` | Admin feedback and dev scaffolding (feature-inventory D4, D13) |
| `llm_providers`, `llm_models`, `provider_llm_api_keys`, `llm_api_key_model` | Website admin key pool. The Learner brings their own Provider (ADR 0003); Provider Connection storage is a separate task |

Kept columns that pointed at dropped tables are removed: `topics.class_id`, and `class_id` on `points`, `point_transactions`, `streak_events`, `user_achievements` (now scoped to the Learner).
`users` keeps the Website's columns on purpose, see the next section.

## The Learner

The Learner (ADR 0001) is row `user_id = 1` of `users` (`LEARNER_ID` in `src/desktop/learner.ts`), created by `ensureLearner()` right after the database opens, before the Local Service reports ready (on a Postgres connection string, `index.ts` does the same before serving). It is idempotent: later launches leave the row and anything the Learner changed on it alone, and the id sequence is moved past it. Every `user_id` column and repository query is unchanged; they all run for this one id.

The Desktop App and the Website run on this same Local Service and database, so identity does not depend on the mode. `authMiddleware` and `getUserIdFromRequest` always resolve the Learner and ignore any `Authorization` header: no JWT, no `JWT_SECRET`, no roles. `GET` and `PATCH /api/learner` show and edit the Learner. The JWT, refresh-token, role and account code, and the route modules for classes, teachers and admin, are in `apps/api/archive` (not compiled; see its README).

`users` still has `password_hash`, `role` and `is_verified`. Repositories read it through the Website model (`select()` lists every column), so dropping them here would break queries that must stay unchanged. For the Learner they are inert: no password, role `user`. Removing them belongs with a task that gives the desktop schema its own `users` model and repository imports.

## Generation jobs and the queue

Generation runs as a background job on pg-boss, which keeps its jobs, retries and outputs in its own `pgboss` schema of this same database (created by pg-boss on first start, not by these migrations). `generation_jobs` (migration `0001`) is what the web client reads: job state, result, or the reason it failed. The queue sits behind `libs/queue`'s `JobQueue`; `startDesktopDatabase` attaches it and the job store once the database is open.

A job still running when the Local Service starts was cut off by the previous process (this process is the only owner of the data folder). It is resumed after the retry delay while attempts remain, otherwise marked failed with "The Local Service stopped while this job was running". The LLM call is never inside a transaction (ADR 0008).
