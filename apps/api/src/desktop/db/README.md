# Desktop database

PGlite (ADR 0008), opened in-process by `openDesktopDatabase()` and run before the Local Service listens (`startDesktopDatabase()` in `src/index.ts`, desktop mode only). Generate migrations with `pnpm db:generate:desktop`.

## Table accounting: 72 Website tables, 31 kept, 41 left out on purpose

Checked by generating the full `src/models` schema and diffing table names against `0000_desktop_baseline.sql`.

| Left out (41) | Why |
|---|---|
| `classes`, `class_enrollments`, `class_feeds`, `class_invites`, `class_topic_comments`, `class_streaks` | Classes (ADR 0001) |
| `assignments`, `assignment_attachments`, `assignment_comments`, `assignment_submissions`, `assignment_submission_attachments` | Class work (ADR 0001) |
| `class_quizzes`, `class_quiz_versions`, `class_quiz_drafts`, `class_quiz_attempts`, `class_quiz_attempt_answers` | Class quizzes (ADR 0001) |
| `learning_materials`, `attachment_in_learning_material`, `learning_material_comments`, `attachment`, `comments` | Class-only content (ADR 0001) |
| `teacher_requests` | Roles (ADR 0001) |
| `plans`, `features`, `plan_features`, `user_subscriptions`, `user_feature_usage`, `transactions` | Plans, subscriptions, payments (ADR 0001) |
| `auth_accounts`, `change_password_requests`, `email_verification_codes`, `roles`, `permissions`, `role_permissions`, `user_roles` | Accounts (ADR 0001) |
| `feedback`, `demo` | Admin feedback and dev scaffolding (feature-inventory D4, D13) |
| `llm_providers`, `llm_models`, `provider_llm_api_keys`, `llm_api_key_model` | Website admin key pool. The Learner brings their own Provider (ADR 0003); Provider Connection storage is a separate task |

Kept columns that pointed at dropped tables are removed: `topics.class_id`, and `class_id` on `points`, `point_transactions`, `streak_events`, `user_achievements` (now scoped to the Learner).
`users` is unchanged here; replacing it with the single local Learner is its own task.

## Generation jobs and the queue

Generation runs as a background job on pg-boss, which keeps its jobs, retries and outputs in its own `pgboss` schema of this same database (created by pg-boss on first start, not by these migrations). `generation_jobs` (migration `0001`) is what the web client reads: job state, result, or the reason it failed. The queue sits behind `libs/queue`'s `JobQueue`; `startDesktopDatabase` attaches it and the job store once the database is open.

A job still running when the Local Service starts was cut off by the previous process (this process is the only owner of the data folder). It is resumed after the retry delay while attempts remain, otherwise marked failed with "The Local Service stopped while this job was running". The LLM call is never inside a transaction (ADR 0008).
