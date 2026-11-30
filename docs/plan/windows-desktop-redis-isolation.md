# Windows desktop Redis isolation

[Issue #30](https://github.com/Do-Zu/dozu/issues/30) tracks removal of hosted infrastructure dependencies from the desktop runtime. The desktop and website use the same Express codebase. The website generation worker uses its configured Redis and Lambda integrations. Desktop generation uses the local PostgreSQL queue and result store and can call the user-configured provider directly.

```mermaid
flowchart TD
    Runtime[Express runtime profile] -->|Desktop| Local[v3 desktop generation]
    Local --> Postgres[(Local PostgreSQL queue and results)]
    Local --> Provider[User-configured generation provider]
    Runtime -->|Website| Website[Website generation]
    Website --> Legacy[Legacy provider and rate limits]
    Website --> BullMQ[BullMQ worker]
    Website --> Lambda[AWS Lambda]
    Legacy --> Redis[(Configured Redis)]
    BullMQ --> Redis
```

## API startup

Both generation services inherit `BaseGenerativeService`. Constructing its legacy OpenAI provider loads the Redis rate-limit client and immediately opens a connection. Load and construct that provider only for the website profile. Guard legacy provider methods with a service-unavailable error if a desktop caller reaches them. The active desktop routes use v3 generation and its PostgreSQL-backed provider state.

The queue, schedules, usage counters, provider cooldown, and notification presence use the desktop implementations in [queue](windows-desktop-queue.md), [generation](windows-desktop-generation.md), [schedule](windows-desktop-schedule.md), [usage](windows-desktop-usage.md), [cooldown](windows-provider-cooldown.md), and [notification presence](windows-notification-presence.md).

## Verification

- The API production build and targeted lint passed.
- Two supervised Windows developer runs exercised PostgreSQL, Express, Next.js, and an OpenAI-compatible loopback fixture. The Express import guard rejected attempts to load legacy Redis or Lambda modules or connect to port 6379. Upload and readback, English and Vietnamese home pages, queued generation retry, result replay after restart, and notes streaming passed.
- The website profile loaded its legacy provider, and the real BullMQ 5.49.1 worker processed a synthetic callback job and saved the expected result to a disposable loopback Redis instance. The fixture started at the callback queue and used synthetic data throughout.
- The original supervisor timed out during Python's model imports before Express started. After the [supervisor readiness change](windows-managed-services.md), two full Windows developer runs passed with PostgreSQL, FastAPI, Express, and Next.js. Both passed authenticated Vietnamese text embedding with 384 finite, normalized values, and kept the Redis and Lambda guard active. Installer and minimum-device performance validation remain open.
