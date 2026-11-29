# Windows desktop queue provider (#51)

```mermaid
flowchart TD
  A[Express startup] --> P{Runtime profile}
  P -->|Website| R[BullMQ 5.49.1 and existing Redis callback worker]
  P -->|Desktop| D[Apply local application migrations]
  D --> Q[Apply BullMQ 6.7.6 migrations in the private bullmq schema]
  Q --> H[Open the loopback API]
  H --> J[Local generation consumer under issue 52]
```

The desktop dependency uses a separate `bullmq-desktop` alias so the website and its existing Lambda producer retain their Redis protocol and BullMQ version. The desktop app runs BullMQ's versioned, transactional migrations on one checked-out client. Application tables remain in `public`. The desktop queue uses one PostgreSQL pool with a six-connection cap and a fixed `bullmq` search path, including listener sessions. Keep at least one pool slot free for short queries when adding workers and event listeners. [BullMQ PostgreSQL backend](https://docs.bullmq.io/guide/postgresql)

The existing worker processes website Lambda callbacks and writes results to Redis. Desktop startup skips that worker and loads the PostgreSQL provider before serving requests. [#52](https://github.com/Do-Zu/dozu/issues/52) will connect desktop generation, job status, durable results, and SSE to the new provider. [#30](https://github.com/Do-Zu/dozu/issues/30) tracks the remaining desktop Redis clients. The word-frequency Redis helper is imported only by `embeddingGenerator.ts`, which has no application import or call site.

Provider shutdown closes workers before event listeners and producers, then releases the queue pool. Express calls this path on a graceful termination signal. The Windows Electron supervisor still needs an orderly API shutdown transport for installed builds.

Two development runs under the Windows Electron supervisor passed from a disposable PostgreSQL 17.12 cluster. The API applied the queue schema before health readiness. A job enqueued through the compiled provider survived a database stop and restart, retried after one intentional failure, delivered a progress event, and returned the expected result. Both runs also passed owner bootstrap, upload/readback, and both home locales. The queue fixture used an isolated test queue. Generation with a user-configured provider and a live website Redis regression run remain open.
