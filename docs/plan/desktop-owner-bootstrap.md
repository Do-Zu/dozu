# Desktop owner bootstrap (#40)

Desktop migration 003 creates one local owner in the same transaction as the singleton record and admin role assignment. It sets a private profile and uses the reserved address `owner@dozu.invalid` as a local database identifier. It creates no password, sign-in record, billing record, or classroom membership. The default display name can be edited through the existing profile workflow once the owner session is connected.

```mermaid
flowchart TD
  A[Apply local schema migrations] --> B{Owner migration recorded?}
  B -->|no| U{Users table empty?}
  U -->|yes| C[Create owner and assign admin role]
  U -->|no| F[Roll back and stop startup]
  C --> S[Record singleton owner]
  B -->|yes| V[Validate existing owner and role]
  S --> V
  V -->|valid| R[Commit and bind API]
  V -->|invalid| F
```

Startup reuses the stored owner ID and preserves profile edits. A populated database without a recorded owner needs an explicit recovery or migration path. The singleton reference prevents account deletion from removing the owner and its dependent study data through the existing API.

## Local session handoff (#14, #28)

The supervisor supplies `DOZU_DESKTOP_UI_ORIGIN` as an exact HTTP origin on `127.0.0.1` and generates `DOZU_DESKTOP_BOOTSTRAP_TOKEN` from 32 random bytes encoded as base64url. Once the Express health endpoint is ready, the host process posts to `/api/desktop/session/bootstrap` with the capability in the Authorization header and no Origin header. The API accepts the capability once per launch. The host must install the returned HttpOnly session cookie into the Electron session before opening the UI.

```mermaid
flowchart TD
  H[Host process with launch capability] --> B[POST private session bootstrap]
  B --> O[Read the migrated owner]
  O --> C[Issue HttpOnly cookie]
  C --> W[Host installs cookie in Electron]
  W --> A[UI calls API from exact loopback origin]
  A --> V[Validate host, origin, and owner session]
```

The session is separate from the bootstrap capability and expires after eight hours without a valid request, or when Express exits. The cookie is limited to the API path and uses SameSite Strict. The host uses the same literal IP for both local services. Loopback cookies cannot be isolated by port, so the API also checks the exact Origin. The website keeps its current token authentication. Desktop Socket.IO remains pending an authenticated handshake.

Remaining work includes installing the cookie from Electron, adapting the renderer to read `GET /api/desktop/session`, designing session renewal and optional browser handoff, gating desktop exclusions, and granting local feature access. Verify the complete handoff on Windows before enabling it in the installer.
