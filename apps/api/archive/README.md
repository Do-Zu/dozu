# Archive

Code the Local Service no longer runs, kept for reference. Nothing here is compiled, tested or importable: it sits outside `src/` (`tsconfig.json` includes only `src/**/*.ts`, Jest only roots in `src/`), and its imports (`@/...`) are not expected to resolve.

Why: ADR 0001. The Desktop App has one Learner and no accounts, and the Website now runs on the same Local Service and database, so there is no second identity system to keep.

| Folder | What | Replaced by |
|---|---|---|
| `auth/` | Sign-up, sign-in, refresh tokens, email verification, password change, Google sign-in, JWT issuing and verification, roles | The Learner (`src/desktop/learner.ts`), `authMiddleware` that always resolves them, `GET/PATCH /api/learner` |
| `multi-user-routes/` | Route modules for classes and class work, teacher requests, admin screens, subscriptions and payments, the class middleware, and the teacher-request and subscription controllers | Nothing: these features are gone (ADR 0001). Their services, repositories and models are still in `src/` and nothing mounts them |

To bring something back, move it into `src/`, fix its imports and register its route in `src/routes/api.routes.ts`. That is new work, not a toggle (ADR 0001).
