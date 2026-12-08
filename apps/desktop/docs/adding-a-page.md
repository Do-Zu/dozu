# Adding a new page and how it renders in the Desktop App

Deep dive, diagram first. Short notes sit under each diagram.

Contents: 1 Big picture, 2 Create a page, 3 Build pipeline, 4 Build patches, 5 Static vs dynamic
routes, 6 Runtime request, 7 Data and API calls, 8 Locale, 9 Decision guide, 10 Debugging.

---

## 1. Big picture

```mermaid
flowchart LR
    subgraph Dev["You (developer)"]
        A["apps/web/src/app/[locale]/my-page/page.tsx"]
    end
    subgraph Build["pnpm --filter dozu-desktop build:ui"]
        B[copy apps/web to .stage]
        C[patch the copy]
        D[next build, DOZU_TARGET=desktop]
    end
    subgraph Out["apps/desktop/ui"]
        E["en/my-page.html<br/>vi/my-page.html<br/>_next/static/..."]
    end
    subgraph Run["Electron at runtime"]
        F[app://dozu resolver]
        G[BrowserWindow]
        H[Local Service API]
    end
    A --> B --> C --> D --> E --> F --> G
    G -->|apiUrl + launch token| H
```

You write the page once in `apps/web`. The desktop build exports it to plain HTML. Electron
serves that HTML over `app://dozu`. Data comes from the Local Service.

---

## 2. Create the page

```mermaid
flowchart TD
    S([Start]) --> Q1{Does the page need a<br/>URL parameter, e.g. an id?}
    Q1 -->|no| F1["Create<br/>[locale]/my-page/page.tsx"]
    Q1 -->|yes| F2["Create<br/>[locale]/my-page/[id]/page.tsx"]
    F1 --> Q2{Needs browser state<br/>or hooks?}
    F2 --> Q2
    Q2 -->|yes| C["Add 'use client' at the top"]
    Q2 -->|no| SC[Server component is fine<br/>it is rendered at build time]
    C --> Q3{Calls the API?}
    SC --> Q3
    Q3 -->|yes| API["Use apiUrl('/api/...')<br/>inside a client component"]
    Q3 -->|no| Q4
    API --> Q4{Should it ship<br/>in the Desktop App?}
    Q4 -->|"folder is in DROP list"| NO[Move it out of that folder<br/>or it is deleted at build]
    Q4 -->|yes| Q5[Link to it with next/link<br/>locale-prefixed path]
    NO --> Q5
    Q5 --> D([Build and open])
```

File layout example:

```mermaid
flowchart TD
    L["[locale]/"] --> H[home/]
    L --> M[my-page/]
    L --> X["documents/"]
    M --> MP[page.tsx]
    M --> MC[components/]
    X --> XI["[id]/"]
    XI --> XP[page.tsx]
    XI --> XL["layout.tsx (optional)"]
```

Rules of thumb:

- Same folder rules as the web app. No desktop-only files are needed.
- Do not read `window` during server render. Guard it or use a client component.
- Never hard-code `http://localhost:4000`. Always `apiUrl(...)`.

---

## 3. Build pipeline step by step

```mermaid
flowchart TD
    A[node scripts/build-ui.cjs] --> B["Delete .stage, create fresh"]
    B --> C["Copy apps/web<br/>skip node_modules, .next, out, docs, .env*"]
    C --> D["Junction node_modules from apps/web"]
    D --> P1["1 remove middleware.ts"]
    P1 --> P2["2 strip 'use server' in i18n/messages.ts"]
    P2 --> P3["3 delete page files in DROP folders"]
    P3 --> P4["4 add generateStaticParams<br/>locale: en, vi<br/>dynamic segments: _"]
    P4 --> P5["5 swap useParams for the shim"]
    P5 --> P6["6 replace NEXT_PUBLIC_API_URL with window.dozu.apiBase"]
    P6 --> P7["7 language switcher calls dozu.setLocale"]
    P7 --> N["next build<br/>DOZU_TARGET=desktop"]
    N --> O["Copy .stage/out to apps/desktop/ui"]
```

`apps/web` itself is never edited. If a patch no longer matches the source, `mustReplace`
throws, so the build fails loudly instead of shipping a half-patched UI.

---

## 4. What each patch means for your page

```mermaid
flowchart LR
    subgraph Rules["Patch"]
        R1[middleware removed]
        R2[server actions removed]
        R3[DROP folders deleted]
        R4[placeholder params]
        R5[useParams shim]
        R6[API base at runtime]
    end
    subgraph Effect["What it means for your page"]
        E1["No redirect or rewrite logic in middleware.<br/>The app:// handler does locale redirects."]
        E2["Do not add 'use server'. Call the API instead."]
        E3["Pages under auth, admin, payment, ... do not exist."]
        E4["Dynamic routes are exported once with id = _"]
        E5["useParams returns the real id from the URL"]
        E6["process.env.NEXT_PUBLIC_API_URL becomes window.dozu.apiBase"]
    end
    R1 --> E1
    R2 --> E2
    R3 --> E3
    R4 --> E4
    R5 --> E5
    R6 --> E6
```

DROP list (in `scripts/build-ui.cjs`): `auth, admin, class-based, teacher, request-teacher,
activities, payment, welcome, about, blogs, tests`.

---

## 5. Static route vs dynamic route output

```mermaid
flowchart TD
    subgraph Static["Static page: [locale]/my-page"]
        S1[source page.tsx] --> S2["en/my-page.html"]
        S1 --> S3["vi/my-page.html"]
    end
    subgraph Dynamic["Dynamic page: [locale]/docs/[id]"]
        D1[source page.tsx] --> D2["layout.tsx generated:<br/>generateStaticParams = id: '_'<br/>dynamicParams = false"]
        D2 --> D3["en/docs/_.html<br/>vi/docs/_.html"]
    end
```

```mermaid
sequenceDiagram
    participant U as User opens /en/docs/abc123
    participant R as app:// resolver
    participant F as ui folder
    participant P as Page in browser
    U->>R: GET /en/docs/abc123
    R->>F: en/docs/abc123.html ?
    F-->>R: not found
    R->>F: dynamic route? use en/docs/_.html
    F-->>R: _ shell
    R-->>P: 200 with _ shell
    P->>P: useParams shim reads abc123 from location.pathname
    P->>P: fetch data for abc123 from API
```

An existing `layout.tsx` inside a dynamic folder is renamed to `_inner-layout.tsx` and wrapped by a
generated server layout, so a `'use client'` layout still works.

---

## 6. Runtime: what happens when the page is opened

```mermaid
sequenceDiagram
    participant W as BrowserWindow
    participant R as app:// resolver (main)
    participant FS as ui/ files
    participant API as Local Service
    W->>R: GET app://dozu/en/my-page
    R->>R: traversal check, locale check
    R->>FS: read en/my-page.html
    FS-->>R: bytes
    R-->>W: 200 + CSP + content-type
    W->>R: GET /_next/static/chunks/*.js
    R-->>W: files (Range supported, 206)
    W->>W: React hydrates page
    W->>API: fetch apiUrl('/api/...') + x-dozu-launch-token
    API-->>W: JSON
```

```mermaid
flowchart TD
    Req[app://dozu/...] --> T{Inside ui root?}
    T -->|no| N404[404]
    T -->|yes| L{Has locale prefix?}
    L -->|no| RED[Redirect to stored locale]
    L -->|yes| E{File exists?}
    E -->|yes| OK[Serve file]
    E -->|no| Dy{Matches a dynamic route?}
    Dy -->|yes| SH["Serve the _ shell (HTML or RSC payload)"]
    Dy -->|no| N404
```

If the new page is not found at runtime, it is almost always one of: not built yet, inside a DROP
folder, or a typo in the path.

---

## 7. Data and API calls

```mermaid
flowchart LR
    subgraph Renderer
        C[Client component]
        U["apiUrl('/api/items')"]
        D["window.dozu.apiBase<br/>http://127.0.0.1:PORT"]
    end
    subgraph Main
        S[Supervisor port + token]
    end
    subgraph Svc[Local Service]
        CORS{CORS: origin app://dozu?}
        RT[Route handler]
        DB[(DOZU_DATA_DIR)]
    end
    S -->|additionalArguments| D
    C --> U --> D
    D -->|fetch with x-dozu-launch-token| CORS
    CORS -->|allowed| RT --> DB
```

```mermaid
flowchart TD
    Q{Where does the data come from?}
    Q -->|"needs a new API endpoint"| A1["Add route in apps/api<br/>CORS already allows app://dozu"]
    Q -->|existing endpoint| A2[Call it with apiUrl]
    A1 --> A3[Client component fetches it]
    A2 --> A3
    Q -->|"static content only"| A4[Render in the page, no API]
    Q -->|"needs server action"| A5[Not supported in export:<br/>use an endpoint instead]
```

---

## 8. Locale handling for the new page

```mermaid
sequenceDiagram
    participant U as User
    participant UI as Language switcher
    participant M as main (LocaleStore)
    participant R as app:// resolver
    U->>UI: choose Vietnamese
    UI->>M: dozu.setLocale('vi') over IPC
    M->>M: write settings.json atomically
    UI->>R: navigate /vi/my-page
    Note over U,R: Next launch
    U->>R: open app://dozu/
    R->>M: read stored locale
    R-->>U: redirect /vi/...
```

New strings: add keys to the existing `messages` files for `en` and `vi`. Only those two locales
are exported. To add one, extend `generateStaticParams` for `locale` in `build-ui.cjs`.

---

## 9. Will my page work? Decision guide

```mermaid
flowchart TD
    A[New page idea] --> B{Folder in DROP list?}
    B -->|yes| X1[Not exported. Choose another folder]
    B -->|no| C{Uses server actions,<br/>route handlers, cookies, headers?}
    C -->|yes| X2[Not supported. Move logic to API]
    C -->|no| D{Needs the id or other URL param?}
    D -->|yes| E["Use useParams from next/navigation<br/>(shim at build) and read in a client component"]
    D -->|no| F[Plain page]
    E --> G{Fetches data?}
    F --> G
    G -->|yes| H["apiUrl + client component"]
    G -->|no| I[Done]
    H --> I
    I --> J[build:ui, then start and open the path]
```

---

## 10. Build, run and debug

```mermaid
flowchart LR
    subgraph Commands
        C1["pnpm --filter dozu-desktop build:ui"]
        C2["pnpm --filter dozu-desktop build:main"]
        C3["pnpm --filter dozu-desktop start"]
        C4["pnpm --filter dozu-desktop smoke"]
    end
    C1 --> C2 --> C3
    C3 --> V[Open app://dozu/en/my-page]
    C4 --> S[Real-Electron smoke checks]
```

```mermaid
flowchart TD
    P[Problem] --> P1{Blank page or 404?}
    P1 -->|404| A1["Check ui/en/my-page.html exists<br/>Check DROP list<br/>Rebuild UI"]
    P1 -->|blank| A2["Open devtools console<br/>look for CSP or fetch errors"]
    A2 --> P2{API call fails?}
    P2 -->|CORS| A3["Is origin app://dozu?<br/>Is DOZU_DESKTOP=1 set for the service?"]
    P2 -->|401 or 403| A4[Missing x-dozu-launch-token:<br/>use apiUrl, not raw fetch to a hard-coded host]
    P2 -->|network error| A5["Check desktop.log in<br/>DOZU_DATA_DIR/logs<br/>service may be restarting"]
    P --> P3{Wrong id in dynamic page?}
    P3 --> A6[Read the id with useParams from next/navigation,<br/>not from props]
    P --> P4{Build fails at a patch?}
    P4 --> A7["mustReplace: the patched web file changed.<br/>Update the patch in build-ui.cjs"]
```

Checklist before opening a PR:

- Page builds with `build:ui`.
- The path opens at `app://dozu/en/<page>` and `/vi/<page>`.
- Dynamic pages open with a real id, not only `_`.
- No hard-coded API host; no server action; not in a DROP folder.
- `pnpm --filter dozu-desktop smoke` still passes.
