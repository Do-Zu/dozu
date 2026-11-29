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

The remaining #40 work includes the authenticated local session handoff, default local feature access, desktop route gating, and first-launch and restart verification. Supervisor credentials must stay out of browser storage.
