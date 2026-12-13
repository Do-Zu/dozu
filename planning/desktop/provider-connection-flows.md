# How the Learner connects a Provider

Source: ADR 0003 and `research/ai-providers.md`. Issues #79 (settings and secret storage), #80 (ChatGPT), #81 (Copilot).

**Status:** PR #109 (issue #78) built the engine these flows plug into: `ProviderConnection`, `createLanguageModel` and the `ProviderResolver` seam. #79 adds the Settings > AI Providers page, the connection routes under `/api/ai/connections` and the safeStorage secret store (ADR 0010); the sign-in flows below are #80 and #81.

## One screen, three ways to connect

Not every Provider offers "click a link, sign in in the browser". The Provider decides, not Dozu.

```mermaid
flowchart TD
    A[Learner opens Settings > Providers] --> B[Picks a Provider from the list]
    B --> C{How does this Provider<br/>let third-party apps connect?}

    C -->|ChatGPT, GitHub Copilot| D[Sign in<br/>button opens the system browser]
    C -->|OpenRouter| E[Sign in with OpenRouter<br/>or paste an API key]
    C -->|Anthropic, Google Gemini, OpenAI API| F[Paste an API key]
    C -->|Ollama, LM Studio, llama.cpp| G[Enter a local address<br/>and optionally a key]

    D --> H[Token returned to the Desktop App]
    E --> H
    F --> I[Test the connection]
    G --> I
    H --> I

    I -->|ok| J[Secret encrypted with Electron safeStorage<br/>in the main process]
    I -->|fails| K[Show the error, nothing saved]
    J --> L[Learner picks a model<br/>from GET /api/ai/models]
```

Not offered: Claude.ai sign-in and Google AI Pro sign-in. Their terms forbid third-party apps from using them, so Claude and Gemini are reached with an API key.

## Sign-in flow (ChatGPT, OpenRouter)

OAuth with PKCE, the system browser and a loopback callback on `127.0.0.1`. The login happens on the Provider's own page, so Dozu never sees the password.

```mermaid
sequenceDiagram
    actor L as Learner
    participant UI as Settings page (renderer)
    participant M as Electron main process
    participant B as System browser
    participant P as Provider (OpenAI / OpenRouter)
    participant S as Local Service (apps/api)

    L->>UI: Click "Sign in with ChatGPT"
    UI->>M: start sign-in (IPC)
    M->>M: Open a loopback listener on 127.0.0.1, make PKCE verifier
    M->>B: Open the Provider's authorize URL
    B->>P: Learner signs in and approves
    P->>B: Redirect to http://127.0.0.1:port/callback?code=...
    B->>M: Callback reaches the loopback listener
    M->>P: Exchange code + verifier for tokens
    P-->>M: Access and refresh token
    M->>M: Encrypt tokens with safeStorage, store the blob
    M-->>UI: Signed in: an id for the stored tokens (no secret crosses to the renderer)
    UI->>S: POST /api/ai/connections with that id
    S->>M: Ask for the access token
    S-->>UI: The new connection and its models
```

GitHub Copilot is the same shape but through a GitHub OAuth App; whether it uses a loopback callback or the device flow is still open (research, open question 3).

## Using the connection when the Learner generates

This part exists today, with the legacy DB resolver standing in for the safeStorage one.

```mermaid
sequenceDiagram
    participant UI as Desktop UI
    participant S as Local Service
    participant R as ProviderResolver
    participant P as Provider

    UI->>S: POST /api/generate/v4/stream { content, type, options.model }
    S->>R: resolve({ connectionId, modelId })
    R-->>S: language model + capabilities
    Note over R: #79 swaps in a resolver that reads the<br/>safeStorage secret; callers do not change
    S->>P: streamed request (apiKey read at call time)
    P-->>S: text deltas
    S-->>UI: SSE packets, then completed (or error)
```

## Open questions

- ~~How the Local Service gets a secret that only the main process can decrypt.~~ Decided in #79 (ADR 0010): the main process holds and decrypts the secret, the Local Service asks for it over `parentPort` when it needs it and keeps it in memory only. Sign-in kinds will use the same channel: main refreshes the token and answers with a fresh one and its expiry.
- Sign in with ChatGPT is a preview. Its limits (streaming Responses API only, no system message, no temperature or top_p) need prompt changes in #80.
- Copilot is an agent runtime, not a plain completion API (#81).
