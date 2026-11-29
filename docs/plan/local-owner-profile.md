# Personal desktop local owner and entitlements (#40)

Status: design plan based on the user's 2026-11-28 personal-app decision. No first-run local owner/session or default desktop entitlement has been implemented yet.

## Product behavior

The desktop app is a single-user local study workspace. It opens directly to the existing UI without public account sign-in, signup, logout/recovery, payment, subscription purchase, or classroom flows. First launch creates one owner record in the local PostgreSQL database. Built-in personal features are available without subscription gates. Keep local profile/settings and applicable owner/admin tools available to that owner. Website authentication, billing, and classroom behavior remain unchanged.

Keep API authentication and data ownership checks active. The local owner is an internal actor that lets existing records and services remain scoped to an owner; it is not a UI login and does not justify a global auth bypass. Provider-dependent actions such as configured AI calls still require the user's own provider credentials and may require internet access.

## Provisioning flow

```mermaid
flowchart TD
  E[Electron desktop profile] --> S[Local supervisor starts PostgreSQL and API]
  S --> M[Apply reviewed schema migrations]
  M --> B[Idempotent desktop bootstrap]
  B -->|none exists| C[Create exactly one local owner]
  B -->|owner already exists| R[Reuse existing local owner]
  C --> P[Apply default local feature entitlement]
  R --> P
  P --> T[Issue short-lived internal app session]
  T --> UI[Open existing study UI directly]
  UI -->|owner-scoped API requests| A[Express authorization middleware]
  A --> DB[(Local PostgreSQL)]
  UI -->|external features only| X[User-configured provider APIs]
  W[Website runtime profile] --> WA[Existing website sign-in and billing]
  D[Desktop profile] -. unavailable .-> N[External login, payment, classroom]
```

The bootstrap must be atomic and idempotent across restarts or a crash during first run. Do not create a new owner on every launch or silently bind a second owner to existing study data.

## Session boundary

- The supervisor owns service credentials and per-launch instance secrets. They never enter renderer storage or page JavaScript.
- The UI needs an owner-scoped application session because current API routes expect authenticated user/role context. Prefer an HttpOnly localhost session cookie issued through a one-time, short-lived bootstrap handshake. Keep the session same-origin/CSRF policy explicit across the UI and API loopback ports.
- If compatibility requires the current bearer-token flow, use a distinct, short-lived local app token and document its XSS exposure; never reuse the supervisor-to-service token as the user session.
- Bind services to loopback and validate Host/Origin plus the request/session boundary. Do not treat localhost as authentication.
- OS-level data ownership is a separate security boundary: the current OS account owns the data root; other OS users do not gain access by sharing a port or installation.
- Website authentication and its external Google/email routes remain on the website profile. Desktop routing must not initialize or fall back to those routes.

## Entitlement rules

- The local desktop entitlement grants all built-in personal-study features without payment or subscription purchase.
- Subscription-only checks must be adapted for the desktop profile without changing website plan enforcement.
- External provider costs, quotas, terms, or required user credentials remain provider-controlled; a local entitlement must not fabricate an external provider key or claim an API action succeeded.
- Do not create payment records, checkout state, classroom host/participant records, or login-account records during local bootstrap.

## Prerequisites and dependencies

- #29: local PostgreSQL cluster, reviewed migrations, and durable owner/profile storage.
- #30: desktop job/state persistence compatible with the retained local study workflows.
- #34: canonical local data root and ownership contract.
- #31/#27: credential ownership and safe provider configuration for retained external APIs; narrow #27 after removing desktop OAuth, payment, and classroom callbacks.
- #11: frontend selects the local desktop profile and runtime-discovered API origin.
- #12/#28: Electron host and supervisor establish the desktop profile, one-time bootstrap channel, and local readiness order.

## Implementation steps

1. Inventory the API's current auth middleware, user/role assumptions, free-plan bootstrap, subscription feature gates, and website routes. Confirm exactly which middleware can remain shared behind a profile adapter.
2. Add a desktop-only bootstrap service after migrations/seeds. In one transaction, create or retrieve one stable local owner and its default local entitlement; reject ambiguous multiple-owner state with recovery guidance.
3. Add a narrow one-time bootstrap endpoint for the supervisor. Require a per-launch capability, bind it to the instance and loopback origin, make it single-use/short-lived, and prevent normal renderer calls from creating arbitrary owners.
4. Issue an app session scoped to the local owner. Prefer a session cookie that is HttpOnly, SameSite-restricted, and paired with explicit CORS/CSRF/Host/Origin checks; adapt the frontend transport through #11.
5. Add explicit capability checks for desktop: login/payment/classroom endpoints return a clear unsupported response; local personal-study endpoints use normal owner authorization. Keep website paths unchanged.
6. Replace subscription-only desktop gates with the default local entitlement while preserving provider credentials, API quotas, external errors, and content-consent rules.
7. Make first-run failure/retry safe: migration failure, low disk, duplicate owner state, lost session secret, and interrupted bootstrap must not create orphaned or duplicate owners.
8. Prove first launch, restart, crash during bootstrap, owner isolation, route/API capability gates, no external login/payment/classroom calls, and unchanged website auth/billing/classroom behavior.

## Acceptance evidence

- A fresh desktop profile creates exactly one local owner and opens directly into the study UI without an external login prompt or request.
- Restart and interrupted-first-run recovery reuse exactly the same local owner and preserve progress.
- Requests without a valid local app session cannot read or mutate owner data; renderer code cannot read supervisor service credentials.
- Built-in local study features are not blocked by subscription status; provider-backed features still report missing user-owned credentials or provider/network errors.
- Desktop login/payment/classroom endpoints and callbacks are unavailable in the desktop profile. The website profile retains its existing behavior and records.
- No cloud account, cloud database, remote application backend, or synchronization is used for local owner provisioning.

## Tracker reconciliation

The live #40 issue remains `status:waiting`, `priority:P0`, `complexity:L` and depends on #29/#30. Its description was updated on 2026-11-29 with the local-owner/default-entitlement rules, desktop login/payment/classroom exclusions, and unchanged website behavior. #12 carries the host boundary; #41/#43 record payment/classroom exclusions; #14 owns the auto-created local owner and secure session. Review #27 against the chosen personal-desktop scope so only retained external integrations remain in its acceptance. Project #40 remains in Todo while its prerequisites are outstanding.
