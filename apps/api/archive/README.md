# Archive

Code the Local Service no longer runs, kept for reference. Nothing here is compiled, tested or importable: it sits outside `src/` (`tsconfig.json` includes only `src/**/*.ts`, Jest only roots in `src/`), and its imports (`@/...`) are not expected to resolve.

Why: ADR 0001. The Desktop App is personal and accountless: one Learner, no sign-in, no classes, plans or payments. The Website is no longer shipped to production and is kept only as a development build; as a development build it runs on this same Local Service and Learner, so no second identity system is kept. A separate Website without login, authentication or classes is planned only after the Desktop App is done; nothing here is meant to serve it.

| Folder | What | Replaced by |
|---|---|---|
| `auth/` | Sign-up, sign-in, refresh tokens, email verification, password change, Google sign-in, JWT issuing and verification, roles | The Learner (`src/desktop/learner.ts`), `authMiddleware` that always resolves them, `GET/PATCH /api/learner` |
| `multi-user-routes/` | Route modules for the admin screens | Nothing: the admin API is not part of the Desktop App (ADR 0001). Their controllers, services and repositories are still in `src/` and nothing mounts them |

Classes, teachers, students and everything that served them (class work, class quizzes, learning materials, class invites, teacher requests, comments, the class streak and the class quiz websocket; issue #74) are deleted too: their routes, controllers, services, repositories, models and tests are only in git history. Plans, subscriptions, feature gating and payments (issue #75) are deleted, not archived: their routes, services, repositories, models and the gating middleware are only in git history. `auth/services/auth.service.ts` still shows the old sign-up creating a free subscription; that call has nothing behind it.

To bring something back, move it into `src/`, fix its imports and register its route in `src/routes/api.routes.ts`. That is new work, not a toggle (ADR 0001).
