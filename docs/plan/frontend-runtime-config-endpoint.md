# Desktop runtime configuration endpoint (#11)

The local Next.js server exposes `GET /api/desktop/runtime-config` as its entry point for discovering the Express API origin. The response is generated at request time and carries `Cache-Control: no-store`. The supervisor supplies these values when starting Next.js.

| Setting | Contract |
| --- | --- |
| `NEXT_PUBLIC_DOZU_BUILD_PROFILE` | Set to `desktop` when building the desktop Next.js artifact. This marker selects the browser behavior. It carries no URL or credentials. |
| `DOZU_RUNTIME_PROFILE` | Must be `desktop` to enable the endpoint. |
| `DOZU_DESKTOP_UI_ORIGIN` | Canonical HTTP origin with literal `127.0.0.1` and an explicit port, matching the request's host. |
| `DOZU_DESKTOP_API_ORIGIN` | Same format as the UI origin, with a different port selected for Express. |

The route returns `{ "uiOrigin": "...", "apiOrigin": "..." }`. Website mode and unexpected hosts receive 404. Missing or invalid desktop settings or a website artifact launched in desktop mode receive 503. The response contains only the two public runtime origins. The supervisor must check this response before opening Electron or advertising the local browser URL.

```mermaid
flowchart TD
  S[Supervisor selects UI and API ports] --> N[Start local Next.js]
  B[Electron or local browser] --> R[GET desktop runtime config]
  N --> R
  R --> V{Valid desktop settings and matching host?}
  V -->|yes| O[Return UI and Express origins]
  V -->|no| E[Return 404 or 503]
  O --> C[Desktop browser validates and shares origin discovery]
  C --> X[Shared Axios client validates request target]
  X --> O2[Read owner from the HttpOnly session]
  O2 --> UI[Open the personal study UI]
  C --> T[GET and POST event streams resolve the local API path]
  C --> P[Profile resolves relative avatar URLs and upload destination]
  C --> D[Study viewers request the owned file by ID]
  D --> A
  C --> U[General upload checks storage profile]
  U -->|website| W[Existing R2 upload flow]
  U -->|desktop multipart upload| A
  X --> A[Local Express API]
  T --> A
  P --> A
```

The shared Axios client waits for validated discovery before attaching headers or dispatching desktop requests. A failed lookup can be retried on a later request. Desktop 401 and 402 responses surface to callers without triggering hosted refresh, login redirects, or subscription modals.

The desktop renderer waits for `GET /api/desktop/session` before mounting study pages. The profile stays in React-accessible memory. Axios, avatar fetch, and event streams use the owner cookie rather than a website bearer token. An unavailable session shows a localized retry message. The local admin owner starts in the study home and retains access to applicable admin routes. The host must install the cookie first through the backend bootstrap.

Both event stream hooks share runtime discovery for desktop and use the configured SSE origin on the website. Cleanup prevents a pending lookup from opening a stale connection after an effect ends or a POST stream is replaced. Packaged verification must cover cookies or local owner authorization, events and completion, and confirm that local GET stream routes serve the response directly. Browser EventSource follows redirects.

Profile avatar paths under `/uploads/` and the existing avatar upload caller now use runtime discovery on desktop. The Express avatar upload route is currently disabled. File serving and avatar upload need the desktop storage and authorization contract before they can be verified end to end. The classroom quiz socket is disabled in the desktop build under the personal app scope.

The shared upload service sends desktop files directly to `POST /api/upload/single` with the browser's multipart boundary and the local API client. It preserves progress and cancellation, validates the returned opaque file ID, and passes the existing response shape to study flows. The website still uses the existing presigned R2 flow. The desktop path requires the [#18](https://github.com/Do-Zu/dozu/issues/18) backend branch and its local database migration.

Desktop learning material and mind map viewers use the authenticated Axios download by file ID and create an in-memory preview from the returned bytes. The browser rejects malformed local IDs before requesting a file. The website uses the existing signed URL. This path requires the desktop metadata and download routes on the #18 backend branch.

The remaining work in [#11](https://github.com/Do-Zu/dozu/issues/11) includes activity fetches, general upload URL construction and responses, the notification socket, and a server-side resolver for any retained SSR requests. Verify random-port startup, browser access, local database readback, and the website profile. The local owner session in #40 and supervisor wiring in #28 remain separate implementation inputs.
