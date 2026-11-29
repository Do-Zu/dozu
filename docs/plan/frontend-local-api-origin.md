# Frontend runtime API origin (#11)

Status: design plan. The website still uses its current API configuration; desktop requires a runtime-discovered local API origin before any page request runs.

## Goal

Keep one Next.js frontend source and one Express backend implementation. The website continues to use its current configured backend deployment. Desktop starts the same Express code locally and must route every retained UI transport to that local instance after the supervisor discovers its port. Do not bake a remote Do-Zu API URL into the desktop client or assume a free fixed port.

Desktop scope also excludes login, payment, and classroom flows. The frontend profile must start with the automatically created local owner and must not call those removed mechanisms. See the [product and data boundary in the project Wiki](https://github.com/Do-Zu/dozu/wiki/Desktop-Architecture-and-Roadmap#product-and-data-boundary).

## Recommended runtime configuration boundary

Have the local service supervisor publish a small, non-secret desktop runtime manifest containing the selected UI origin and Express API origin. The Next.js local server serves it from a dynamic, no-store same-origin endpoint; its API origin comes from runtime environment provided by the supervisor, not a `NEXT_PUBLIC_*` value inlined at build time. The browser loads and validates the manifest before first-party requests. Website builds continue using their existing API configuration.

Only public endpoint metadata belongs in this manifest. Never include PostgreSQL credentials, supervisor-to-service tokens, local-owner bootstrap capabilities, provider secrets, filesystem paths, or signing keys.

## Request flow

```mermaid
flowchart TD
  S[Local supervisor] -->|allocate and verify endpoints| API[Local Express API]
  S -->|start Next.js with runtime API origin| NEXT[Local Next.js standalone server]
  E[Electron main] -->|wait for healthy UI origin| NEXT
  E -->|open exact local origin| W[Sandboxed renderer]
  W -->|same-origin no-store config request| C[Runtime endpoint metadata]
  C -->|validated loopback API origin only| W
  W --> AX[Axios and typed API wrappers]
  W --> RAW[Raw fetch/Axios callers]
  W --> WS[Socket.IO and SSE]
  W --> FILE[Upload/download/media URLs]
  AX --> API
  RAW --> API
  WS --> API
  FILE --> API
  API --> DB[(Local PostgreSQL and files)]
  WEB[Hosted website build] -->|existing configured API origin| WEBAPI[Website runtime profile]
```

The desktop renderer and API use explicit loopback origins and exact CORS/Host/Origin rules. Loopback is not authentication: the local-owner session and the service-instance credential remain separate, and the renderer sees neither filesystem paths nor the service credential. An optional local browser session uses the same running backend and runtime manifest; it does not create a cloud identity or synchronize data.

## Source audit scope

Inventory every first-party transport in `apps/web`, not just the shared Axios wrapper:

- configured `NEXT_PUBLIC_API_URL`, Axios instances/interceptors, and typed `src/api/api.ts` wrappers;
- raw `fetch`, raw Axios, SSR/server components, middleware and Next route handlers;
- Socket.IO, WebSocket, Server-Sent Events and reconnect URLs;
- multipart uploads, downloads, generated files, previews, avatars and media range requests;
- absolute URLs returned by API responses, refresh-token and auth interceptors, third-party URLs and redirect targets.

Separate Do-Zu first-party endpoints from external providers. Rewrite only first-party endpoints. Preserve provider URLs, error behavior and existing website routing. Every desktop transport must use one validated origin resolver; no page or component should choose a second hard-coded base URL.

## Implementation steps

1. Inventory all first-party transports and classify web server/client execution, authenticated session needs, upload/download behavior, and realtime reconnect semantics.
2. Add a desktop-only dynamic runtime-config route in the local Next server. Return only exact UI/API origins, with `Cache-Control: no-store`; return unavailable outside the desktop profile.
3. Add a shared frontend endpoint resolver: web uses the current build configuration; desktop awaits runtime configuration and accepts only the supervisor-approved loopback host/origin.
4. Route Axios wrappers and interceptors through that resolver. Preserve website refresh behavior. Desktop owner-session bootstrap is supplied by #40 and must not fetch the old hosted login service.
5. Replace direct fetch/Axios, SSR, Socket.IO/SSE, and file URL construction with the same resolver; preserve streaming, multipart, range, retry, and cancellation semantics.
6. Have #28 pass the selected API origin to Next and the exact UI origin to the API's allowlist. Fail desktop readiness if endpoint discovery or health validation fails.
7. Gate desktop-only removed login/payment/classroom routes and requests in the desktop profile; do not alter the website profile.
8. Prove route coverage, origin rejection, no secret/path exposure, provider URL preservation, local browser reuse, and unchanged website build/runtime behavior.

## Acceptance evidence

- Search/source audit shows no desktop first-party transport still uses a hosted URL, hard-coded port, or independent base-origin logic.
- A packaged desktop uses the actual runtime-discovered Express origin for every page/service/realtime/file operation; conflicting or non-loopback origins fail closed.
- Website build and API routing remain unchanged under the website profile.
- Socket reconnection, SSE, multipart, file range/download, SSR and auth/session refresh work through the correct profile.
- The runtime manifest is same-origin, non-cacheable, and contains no service secret, owner-bootstrap token, local path or provider credential.
- Desktop login, payment and classroom calls are disabled server-side as well as hidden from desktop navigation.

## Dependencies and current tracker state

- #6 workspace/build foundation is complete.
- #40 local backend profile and first-run owner are prerequisites for desktop session setup.
- #34 supplies the data-root boundary; #28 later supplies dynamic endpoint discovery/readiness.
- Live #11 is still `status:waiting`, `priority:P1`, `complexity:L`, with #6 and #40 as dependencies. No issue status is changed by this plan.
