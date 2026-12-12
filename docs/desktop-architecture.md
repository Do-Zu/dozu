# Desktop App architecture

How the Dozu **Desktop App** is put together: what runs on the Learner's machine, how the pieces start and talk to each other, and where data lives. Every box below traces to an accepted decision in [`docs/adr/`](adr/). Where a decision is still open, the diagram says so.

Terms follow [GLOSSARY.md](../GLOSSARY.md): **Desktop App**, **Local Service**, **Learner**, **Provider**, **Provider Connection**.

Contents: [1. System overview](#1-system-overview) · [2. Launch sequence](#2-launch-sequence) · [3. How the UI is served](#3-how-the-ui-is-served) · [4. AI generation flow](#4-ai-generation-flow) · [5. Import and search flow](#5-import-and-search-flow) · [6. Data on disk](#6-data-on-disk) · [7. Open points](#7-open-points)

---

## 1. System overview

One installed app, one Learner, no Dozu server. The only traffic that leaves the machine goes to the Provider the Learner chose (and nowhere at all with a local model runner).

```mermaid
flowchart TB
    subgraph machine["Learner's machine (Windows x64 first)"]
        direction TB

        subgraph electron["Desktop App (Electron)"]
            direction TB
            main["<b>Main process</b><br/>supervisor<br/>single-instance lock · app:// handler<br/>safeStorage secrets · backups"]
            renderer["<b>Renderer</b> (sandboxed window)<br/>Next static export<br/>loaded from app://dozu"]
            preload["<b>Preload</b><br/>contextBridge exposes<br/>apiBase + launch token"]
            main -- "creates window" --> renderer
            preload -.-> renderer
        end

        subgraph svc["Local Service (Node process)"]
            direction TB
            api["Express API<br/>+ SSE · launch-token check<br/>CORS: app://dozu only"]
            jobs["Job queue<br/>pg-boss"]
            embed["Embeddings<br/>onnxruntime-node<br/>MiniLM-L12 multilingual"]
            prov["Provider abstraction<br/>one interface, many Providers"]
            api --- jobs
            api --- embed
            jobs --- prov
        end

        subgraph store["Local storage (DOZU_DATA_DIR)"]
            direction TB
            pglite[("<b>PGlite</b><br/>Postgres on WASM, in-process<br/>Drizzle schema · pgvector · pg-boss tables")]
            files["Uploads · models (ONNX) · logs · backups"]
        end

        main -- "forks, passes data dir, token<br/>(secrets are asked for over parentPort,<br/>never passed at fork)" --> svc
        renderer -- "fetch / EventSource<br/>http://127.0.0.1:&lt;port&gt;/api" --> api
        api --> pglite
        jobs --> pglite
        embed --> pglite
        api --> files
        main -- "periodic dumpDataDir" --> files
    end

    subgraph ext["Reached only if the Learner connects them"]
        hosted["Hosted Providers<br/>OpenAI · Anthropic · GitHub Copilot<br/>Gemini · OpenRouter"]
        localrun["Local model runner<br/>Ollama · LM Studio<br/>(works fully offline)"]
        yt["YouTube<br/>(transcripts)"]
    end

    prov -- "HTTPS" --> hosted
    prov -- "localhost" --> localrun
    api -- "HTTPS" --> yt

    classDef proc fill:#e8f0fe,stroke:#4a6fa5,color:#111
    classDef data fill:#fff4e0,stroke:#b8860b,color:#111
    classDef out fill:#f3f3f3,stroke:#888,color:#111,stroke-dasharray: 4 3
    class main,renderer,preload,api,jobs,embed,prov proc
    class pglite,files data
    class hosted,localrun,yt out
```

| Part | Responsibility | Decided in |
| --- | --- | --- |
| Main process | Starts everything in order, holds the single-instance lock, serves the UI, stores Provider secrets with the OS (`safeStorage`), takes backups | [0008](adr/0008-pglite-is-the-local-database.md), [0009](adr/0009-ui-is-a-static-export-served-by-electron.md), [0003](adr/0003-learner-brings-their-own-provider.md), [0010](adr/0010-main-process-holds-provider-secrets.md) |
| Renderer | The existing Next UI as a static export; no Next server at runtime | [0009](adr/0009-ui-is-a-static-export-served-by-electron.md) |
| Local Service | All business logic. The **only** process that opens the database | [0008](adr/0008-pglite-is-the-local-database.md) |
| PGlite | The single database: schema, queue, vectors | [0008](adr/0008-pglite-is-the-local-database.md), [0002](adr/0002-remove-redis.md) |
| Embeddings | Computed in the Local Service; no Python, no second port | [0006](adr/0006-embeddings-run-in-the-node-backend.md), [0007](adr/0007-python-is-a-development-tool.md) |
| Provider abstraction | Every AI feature goes through one `LlmClient` (`apps/api/src/ai`, built on the Vercel AI SDK) to the Learner's own Provider. Replies are validated against a schema per generation type; models that cannot enforce a schema get it in the prompt, so local runners work | [0003](adr/0003-learner-brings-their-own-provider.md) |

What is deliberately **not** in the picture: Redis, a Python runtime, Whisper, Gotenberg, headless Chromium, a Next server, accounts and tokens, payments, classes. See ADRs [0001](adr/0001-desktop-is-personal-and-accountless.md), [0002](adr/0002-remove-redis.md), [0005](adr/0005-files-are-read-as-text.md), [0007](adr/0007-python-is-a-development-tool.md).

---

## 2. Launch sequence

The bar for the Desktop App is that it launches reliably, so the order is strict and each step has one owner. The Main process does not open a window until the Local Service reports it is ready.

```mermaid
sequenceDiagram
    autonumber
    actor L as Learner
    participant M as Main process
    participant S as Local Service
    participant D as PGlite
    participant R as Renderer

    L->>M: Launch Dozu
    M->>M: requestSingleInstanceLock()
    alt another instance already running
        M-->>L: Focus the existing window, exit
    end
    M->>M: Resolve DOZU_DATA_DIR, take the data-dir lock file
    M->>M: Generate per-launch token
    M->>S: Fork (utilityProcess) with data dir, token, port 0
    S->>D: Open data directory (only process allowed to)
    S->>D: Run migrations, seed the single local Learner
    S->>D: Start pg-boss
    S->>S: listen(127.0.0.1, random port)
    S-->>M: { ready, port }
    M->>M: Register app:// protocol handler
    M->>R: Open window (preload carries apiBase + token)
    R->>M: Load app://dozu/en/home
    M-->>R: HTML + assets from the export
    R->>S: GET /api/... with X-Dozu-Launch header
    S-->>R: Data
    Note over M,D: On quit: drain the Local Service, close PGlite, release the lock.<br/>Periodic backups run while the app is open.
```

Why the guards exist:

- **Single instance + lock file.** PGlite has no locking; two writers silently lost about 1,000 acknowledged commits in testing ([ADR 0008](adr/0008-pglite-is-the-local-database.md)).
- **Port 0 and `{ ready, port }`.** The port is chosen at launch, so the UI cannot bake the API address in at build time. It arrives through the preload ([ADR 0009](adr/0009-ui-is-a-static-export-served-by-electron.md)).
- **Launch token.** The API is unauthenticated by design (there are no accounts), so without the token any local process or web page could call a loopback port.

---

## 3. How the UI is served

There is no Next server. Electron serves files from the static export through a custom `app://` protocol, and the handler takes over the two jobs Next's middleware and server used to do.

```mermaid
flowchart LR
    req["Request<br/>app://dozu/&lt;path&gt;"] --> loc{"First path segment<br/>is a locale?<br/>(en · vi)"}
    loc -- "no (/, /home)" --> redir["307 redirect to<br/>/&lt;stored locale&gt;/..."]
    redir --> req
    loc -- "yes" --> exact{"Exact file in the<br/>export?"}
    exact -- "yes" --> serve["Serve file<br/>(HTML · JS · CSS · image)"]
    exact -- "no" --> shell{"Matches a<br/>placeholder shell?<br/>(a path segment is _)"}
    shell -- "yes, e.g. /en/topics/42" --> shellserve["Serve the shell<br/>en/topics/_.html<br/>(or its RSC .txt payload)"]
    shell -- "no" --> nf["404"]
    shellserve --> read["Component reads the real id<br/>from usePathname()<br/>(useParams returns _)"]

    classDef note fill:#fff4e0,stroke:#b8860b,color:#111
    class read note
```

Consequences worth knowing before touching UI code (full list in [ADR 0009](adr/0009-ui-is-a-static-export-served-by-electron.md)):

- Read route ids from the URL, never from Next's `useParams`.
- `middleware.ts` does not run in an export; locale redirects live in the protocol handler, and the Learner's locale must be stored where the handler can read it.
- `next/image` runs unoptimized; remote images need the internet unless bundled.

---

## 4. AI generation flow

Generating flashcards, quizzes, mind maps and the like is a background job so that a slow or failing Provider never blocks the UI. Status and results live in the database, not in a cache.

The UI that shows content as it is written uses `POST /api/generate/v4/stream` instead: server-sent events straight from the Provider, with no job, no queue and nothing stored. If the UI goes away, the Provider call is aborted.

```mermaid
sequenceDiagram
    autonumber
    participant R as Renderer
    participant A as Local Service API
    participant Q as pg-boss worker
    participant D as PGlite
    participant P as Provider
    participant M as Main process

    R->>A: POST /api/generate (X-Dozu-Launch)
    A->>D: Enqueue job (retries, backoff)
    A-->>R: jobId
    R->>A: Open SSE stream for jobId
    Q->>D: Take next job
    Q->>M: Need the Learner's Provider Connection secret (parentPort request)
    M-->>Q: Decrypted secret (OS-encrypted at rest; kept in Local Service memory only)
    Q->>P: Stream completion
    P-->>Q: Chunks
    Q->>D: Save result / error on the job row
    A-->>R: SSE: progress, then result
    Note over Q,P: PGlite is single-connection, so no transaction is held open while waiting on the Provider.
```

**Provider Connection** depends on the Provider ([ADR 0003](adr/0003-learner-brings-their-own-provider.md)):

```mermaid
flowchart LR
    conn["Provider Connection"] --> a["Sign in<br/>ChatGPT · GitHub Copilot"]
    conn --> b["API key<br/>Anthropic · Google Gemini · OpenRouter"]
    conn --> c["Local address<br/>Ollama · LM Studio"]
    a --> sec[("Secrets encrypted by the OS<br/>(safeStorage) — never in the database")]
    b --> sec
    c --> none["No secret needed"]
```

---

## 5. Import and search flow

The Desktop App only reads **text**: PDF content and YouTube transcripts ([ADR 0005](adr/0005-files-are-read-as-text.md)). Embeddings are computed locally and searched per topic.

```mermaid
flowchart LR
    pdf["PDF"] --> extract["Extract text<br/>(unpdf, in-process)"]
    yt["YouTube transcript"] --> extract
    extract --> norm["Normalize to NFC"]
    norm --> split["Split into chunks<br/>≤ 128 tokens<br/>(PDF: per page)"]
    split --> emb["Embed<br/>onnxruntime-node<br/>paraphrase-multilingual-MiniLM-L12-v2"]
    emb --> ins[("PGlite · pgvector column<br/>+ model id per vector")]

    q["Search query"] --> qe["Embed query"] --> srch["Exact distance search<br/>limited to one topic"]
    ins --> srch --> res["Ranked chunks"]
```

Each vector records the model that made it and the text it was made from. `onnxruntime-node` is pinned to an exact version because other versions give different vectors; changing it or the model changes the model id, and the Local Service re-embeds the older vectors in the background from their stored text, leaving them out of search until then ([ADR 0006](adr/0006-embeddings-run-in-the-node-backend.md), [apps/api/src/desktop/db/README.md](../apps/api/src/desktop/db/README.md#vectors)).

The model runs in a worker thread of the Local Service and is loaded on the first embedding, after its files' SHA256 are checked; a failed load answers 503 and is retried on the next request. The model files ship with the app (`<resources>/models/…`), not in the data folder ([apps/api/src/embedding/README.md](../apps/api/src/embedding/README.md)).

---

## 6. Data on disk

Everything lives under one absolute, writable `DOZU_DATA_DIR`, which the Main process supplies before spawning the Local Service.

```mermaid
flowchart TB
    root["DOZU_DATA_DIR"]
    root --> db["PGlite data directory<br/><i>single owner: Local Service</i>"]
    root --> up["uploads/"]
    root --> logs["logs/"]
    root --> bak["backups/<br/><i>periodic dumpDataDir</i>"]
    root --> lock["lock file<br/><i>one instance only</i>"]
    root --> secrets["provider-secrets.json<br/><i>encrypted per entry with safeStorage;<br/>only the main process reads it</i>"]
```

| Fact | Detail |
| --- | --- |
| Durability | PGlite never fsyncs: data survives a killed process, **not** power loss or an OS crash. Periodic backups mitigate this. |
| Concurrency | Single connection. Do not span a transaction over an LLM call or other long work. |
| Starting state | Empty database. Nothing is imported from the former production Website. |
| Provider secrets | In `provider-secrets.json`, never in the database. On Windows they are protected with DPAPI: other Windows users and other machines cannot decrypt them, but **any app running as the same Windows user can**. Copying the data folder to another machine leaves the keys unreadable, so the Learner reconnects. |
| Directory layout | The folder names above are illustrative; the exact layout is owned by the scaffold and storage-path tasks. |

---

## 7. Open points

Not settled by an ADR yet, so the diagrams stay silent or hedge on them:

- **Local Service hosting.** Drawn as a separate Node process (Electron `utilityProcess`), which is the direction in [planning/desktop/architecture-options.md](../planning/desktop/architecture-options.md) (Option B). The scaffold task confirms it. That document predates ADRs 0006, 0008 and 0009 for the database and UI host; where they differ, the ADRs win.
- **Future AI sidecar.** [ADR 0007](adr/0007-python-is-a-development-tool.md) allows a Rust or Go inference sidecar later, started by a sidecar supervisor in Main. Not in v1, so not drawn.
- **Packaging.** `onnxruntime-node` inside a packaged Electron app on a clean Windows machine, the installer, code signing and auto-update are still unproven. Windows installs need the Visual C++ runtime.
- **Revisit triggers** that would change this picture: native PostgreSQL if power-loss durability becomes mandatory ([0008](adr/0008-pglite-is-the-local-database.md)); the Next standalone server if a shipped page needs server rendering ([0009](adr/0009-ui-is-a-static-export-served-by-electron.md)).
