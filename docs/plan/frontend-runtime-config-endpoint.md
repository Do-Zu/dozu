# Desktop runtime configuration endpoint (#11)

The local Next.js server exposes `GET /api/desktop/runtime-config` as its entry point for discovering the Express API origin. The response is generated at request time and carries `Cache-Control: no-store`. The supervisor supplies these values when starting Next.js.

| Setting | Contract |
| --- | --- |
| `DOZU_RUNTIME_PROFILE` | Must be `desktop` to enable the endpoint. |
| `DOZU_DESKTOP_UI_ORIGIN` | Canonical HTTP origin with literal `127.0.0.1` and an explicit port, matching the request's host. |
| `DOZU_DESKTOP_API_ORIGIN` | Same format as the UI origin, with a different port selected for Express. |

The route returns `{ "uiOrigin": "...", "apiOrigin": "..." }`. Website mode and unexpected hosts receive 404. Missing or invalid desktop settings receive 503. The response contains only the two public runtime origins.

```mermaid
flowchart TD
  S[Supervisor selects UI and API ports] --> N[Start local Next.js]
  B[Electron or local browser] --> R[GET desktop runtime config]
  N --> R
  R --> V{Valid desktop settings and matching host?}
  V -->|yes| O[Return UI and Express origins]
  V -->|no| E[Return 404 or 503]
  O -.-> C[Planned client resolver for all first-party transports]
  C -.-> A[Local Express API]
```

The remaining work in [#11](https://github.com/Do-Zu/dozu/issues/11) is to connect the client resolver, migrate every first-party transport, and verify random-port startup, browser access, local database readback, and the website profile. The local owner session in #40 and runtime wiring in #28 remain separate implementation inputs.
