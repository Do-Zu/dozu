# Windows desktop generation jobs (#52)

```mermaid
flowchart TD
  U[Authenticated local owner] --> E[Enqueue on existing generation endpoint]
  E --> Q[Persist the owner ID and request in BullMQ PostgreSQL]
  Q --> W[Local generation worker]
  W --> L[Read configured model and reserve local quota]
  L --> P[Call the configured model provider]
  P --> J[Store progress and result on the job]
  J --> S[Serve owner-scoped status and SSE]
  P -->|Failed call| R[Retry with backoff or record terminal failure]
  R --> J
```

The desktop owner uses the existing `/api/generate/v3/text/llm` request, including the compressed payload the web client sends. The local server bounds the expanded content before enqueueing. Website plan checks and the Redis/Lambda callback path remain on the website profile. Desktop jobs resolve provider credentials from local settings at execution time. Queue payloads store the request and owner ID without storing the provider key. Model request counts use the local database and one atomic reservation per outbound attempt.

The queue retains terminal jobs for up to 24 hours and keeps up to 200 per terminal state. Status and SSE verify ownership before returning job data. A new SSE connection reads the durable state, including a completed result after restart. The worker only generates a result. Study mutations remain separate from retry or recovery. A job interrupted during an outbound provider call can repeat that call after recovery.

The retained generation UI has no job cancellation or removal endpoint. The immediate streaming route used by the notes UI also reads the desktop provider settings and reserves the same local quota. Immediate streaming remains tied to the live request.

Two supervised Windows development starts exercised the normal HTTP routes with a disposable OpenAI-compatible loopback endpoint and a real PostgreSQL cluster. The first request queued compressed text, recorded progress, retried an HTTP 503, and completed. The second start replayed the stored result over SSE and status without calling the provider again. Immediate streaming returned both fixture chunks and used the same quota table. Unauthenticated and unknown-job status requests were rejected. This checks the provider protocol but leaves a live external provider run and recovery from an interrupted active request open. The renderer still needs a way to rediscover recent job IDs after an app relaunch.
