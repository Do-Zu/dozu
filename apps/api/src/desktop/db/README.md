# Desktop database

PGlite (ADR 0008), opened in-process by `openDesktopDatabase()` and run before the Local Service listens (`startDesktopDatabase()` in `src/index.ts`, desktop mode only). Generate migrations with `pnpm db:generate:desktop`.

## Table accounting: 46 tables, 33 kept, 13 left out on purpose

Checked by listing every `pgTable` in `src/models` and diffing the names against the desktop migrations (`0000_desktop_baseline.sql` has 31 tables, `0001_generation_jobs.sql` and `0002_provider_connections.sql` add one each); `pnpm db:generate:desktop` reports no schema changes. The plan, subscription, feature-usage and payment tables (#75) and the class, class work, class quiz, learning material, teacher request, class streak and comment tables (#74) had no desktop table and no longer have a Website model either: ADR 0001 drops those features and nothing reads or writes them.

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
