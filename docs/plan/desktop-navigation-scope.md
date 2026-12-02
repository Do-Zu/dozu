# Desktop personal navigation

The desktop profile uses an automatic local owner. The sidebar hides sign-in, sign-out, upgrade, and administrative subscription, revenue, and payment links. Owner tools and theme and language settings remain available. The website profile retains its existing navigation.

```mermaid
flowchart TD
  B[Build profile] --> D{Desktop}
  D -->|Yes| P[Show personal navigation and owner tools]
  D -->|No| W[Show website navigation and account controls]
```

Desktop requests for excluded authentication, payment, classroom, and teacher routes redirect to the local home page. Administrative payment, revenue, subscription, plan, and teacher-request routes use the same redirect. The redirect checks complete path segments and retains English or Vietnamese when present. Website routes continue through the existing locale middleware.

All retained screens still require a separate feature audit. Test both build profiles and the packaged desktop renderer before release.

The desktop production build redirected English, Vietnamese, nested, and unprefixed examples to the matching home locale. It served `/vi/admin/llm-providers` and kept `/en/payment-history` outside the payment prefix check. Both desktop and website builds compiled. The website build served HTTP 200 for localized payment, login, classroom, and admin-payment pages when launched on `localhost`. The prior probe bound the server to `127.0.0.1`, while the website's locale rewrite targeted `localhost`; its resulting proxy errors were a test-host configuration issue. Authenticated workflows still require the configured website backend.

An assembled Windows package containing the updated desktop web build passed the localized login, payment, classroom, and admin-payment redirects and served the provider-administration page on two launches. The four local services started, and the database cluster and wrapped provider key survived restart. The study window appeared in 24.6 s on the fresh-profile run and 6.1 s on restart. These observations show that startup timing varies and need repetition on the required hardware.

A separate renderer probe opened the owner menu on a fresh profile and after restart. Both runs showed the local owner, theme and language options. The rendered home page and open owner menu contained no login, logout or upgrade control. The probe also repeated the route checks and verified database and provider-key persistence.

An additional packaged-renderer probe opened the provider administration page on fresh and restarted profiles. The admin sidebar rendered Dashboard, Users, Feedback and Stats. It contained no subscription, revenue, payment, login or logout link. Both runs repeated the desktop route checks and confirmed local database and provider-key persistence. The [latest unsigned installer](windows-desktop-nsis.md) includes these web changes and remains subject to clean-machine testing and signing.
