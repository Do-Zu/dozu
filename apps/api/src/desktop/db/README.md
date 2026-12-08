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
