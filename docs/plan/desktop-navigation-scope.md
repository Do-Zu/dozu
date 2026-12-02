# Desktop personal navigation

The desktop profile uses an automatic local owner. The sidebar hides sign-in, sign-out, upgrade, and administrative subscription, revenue, and payment links. Owner tools and theme and language settings remain available. The website profile retains its existing navigation.

```mermaid
flowchart TD
  B[Build profile] --> D{Desktop}
  D -->|Yes| P[Show personal navigation and owner tools]
  D -->|No| W[Show website navigation and account controls]
```

Direct desktop routes and all retained screens still require a separate feature audit. Test both build profiles and the packaged desktop renderer before release.
