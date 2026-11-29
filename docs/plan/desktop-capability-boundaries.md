# Personal desktop capability boundaries plan (#27, #41, #42, #43)

Status: scope decisions are recorded; implementation and website regression evidence remain open.

## Accepted product scope

- Desktop creates one local owner automatically, unlocks built-in personal features, and retains applicable owner/admin tools.
- Desktop excludes public account sign-in, payment/checkout, and classroom participation/hosting.
- The existing website retains every page, route, integration, and behavior. Desktop exclusions must not delete shared source, data schemas, website routes, or website capabilities.
- Genuine third-party APIs remain available where a retained desktop feature needs them. Internet use does not make an external service the authoritative data store.

## Capability flow

```mermaid
flowchart TD
  REQUEST[Renderer route or API request] --> PROFILE{Runtime profile}
  PROFILE -->|website| WEB[Existing website auth, billing, email, classroom behavior]
  PROFILE -->|desktop| OWNER[Local owner session]
  OWNER --> POLICY{Desktop capability}
  POLICY -->|retained local feature| LOCAL[Local API, DB, files, jobs]
  POLICY -->|retained external provider| SECRET[User-owned credential via OS vault]
  SECRET --> INTERNET[Real provider API over internet]
  POLICY -->|sign-in, payment, or classroom excluded| DENY[Localized unavailable/redirect response]
  LOCAL --> DATA[Local data remains canonical]
  INTERNET --> DATA
```

## Implementation sequence

1. Use one explicit profile/capability policy shared by navigation and backend authorization; hiding a link alone is not an access control.
2. Create the desktop owner session locally and bind it to the managed app process. Keep website account/auth middleware unchanged.
3. Remove or redirect desktop navigation for sign-in, checkout/subscription purchase, and classroom/teacher/student flows. Preserve the existing pages and route behavior in the website build.
4. Reject desktop API mutations for payment settlement/entitlements and classroom hosting/participation. Do not fake success or silently write mock records.
5. Preserve genuine email and AI/provider calls only for retained workflows, using user-owned credentials and the #27 callback/security decisions. Do not add authentication or password-recovery email to the personal desktop.
6. Check roles and owner/admin tools against the personal single-owner model; remove multi-account-only operations from desktop access without changing website admin behavior.

## Acceptance evidence

- Direct desktop navigation/API calls to excluded capabilities produce a translated, non-mutating response.
- Desktop local features are available without a subscription paywall.
- The same excluded workflows remain functional on the website, including real billing, classrooms, and account flows.
- Retained external integrations make only user-triggered requests, handle missing/revoked credentials and network failures, and never store canonical Do-Zu data remotely.
- Route/page parity inventory is reviewed against the accepted desktop scope amendment and website audit.

## OAuth and public-callback constraints (#27)

Desktop OAuth clients are public clients: a client secret embedded in an installer cannot be treated as confidential. Desktop sign-in is excluded by the product decision, so this flow must not be added to first launch. If a retained feature later needs user-authorized OAuth, prefer the system browser, authorization-code flow with PKCE, state validation, and a short-lived one-use callback bound only to `127.0.0.1` or `::1`, when that provider supports desktop clients. Google's current desktop guidance recommends the system browser and loopback redirect for Windows, macOS, and Linux desktop clients, and supports PKCE ([Google desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app), [RFC 8252](https://www.rfc-editor.org/rfc/rfc8252.html)).

A callback or webhook that must be reached by an external provider cannot target an app bound only to localhost. If a retained provider requires a public callback or confidential server credential, record that feature as unavailable in a self-hosted desktop until the provider offers a secure native/public-client flow; do not ship a shared secret, expose the local service, or silently introduce a Do-Zu cloud relay. Desktop payments are excluded, so payment webhooks are not a v1 desktop requirement. The website keeps its existing callback and billing behavior.

## Unresolved decisions

- #27 must inventory retained integrations and verify each provider's supported public-client/callback options before implementation. The desktop user-owned credential setup and callback limits must be explicit.
- Email is retained only where a non-auth desktop workflow has a real use; confirm the source audit before packaging any email adapter.
- No central Do-Zu service or cloud sync is part of this architecture.
