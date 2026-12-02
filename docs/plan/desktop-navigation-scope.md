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

The desktop production build redirected English, Vietnamese, nested, and unprefixed examples to the matching home locale. It served `/vi/admin/llm-providers` and kept `/en/payment-history` outside the payment prefix check. Both desktop and website builds compiled. A standalone website probe without its backend configuration returned HTTP 500 for the tested pages, so website runtime behavior still requires verification with its configured services.
