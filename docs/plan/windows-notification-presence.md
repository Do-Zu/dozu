# Windows desktop notification presence (#56)

```mermaid
flowchart TD
  N[Existing notification producer] --> D[Commit the owner notification in PostgreSQL]
  O[Desktop renderer opens a loopback event stream] --> A[Verify Origin and owner session cookie]
  A --> P[Allocate one process-local stream slot]
  D --> R[Read the owner's committed records]
  P --> R
  R --> U[Deliver unread notifications and advance the cursor]
  U -->|Reconnect| A
  P -->|Disconnect or shutdown| C[Release the stream slot]
```

The website notification service uses `websocket:user:sockets` sets and `websocket:socket:user` reverse keys with a 24-hour expiry. Its Socket.IO notifications initializer remains disabled, as it was before this change. The website's generation and quiz Socket.IO setup remains in place. Desktop uses its existing loopback owner boundary and adds an SSE endpoint under `/api/notifications/stream`. The renderer opens it after loading the owner session.

Desktop persists notification history and read state in PostgreSQL. A write locks the owner row before assigning a sequence ID so concurrent notifications become visible in cursor order. History, mark-read and clear accept only the current owner ID. The stream reads from the same durable history, replays recent unread notifications for a fresh listener, and resumes after `Last-Event-ID` when reconnecting. [EventSource reconnect behavior](https://html.spec.whatwg.org/multipage/server-sent-events.html#the-last-event-id-header)

Each API process tracks at most eight open notification streams. Disconnect and HTTP shutdown release their slots. Delivery stops if a client stops draining its stream, and the client can reconnect from its last completed event. The API reads notifications in batches of 50 and keeps presence in memory. A restarted API reconstructs presence from authenticated connections. Existing reminder scheduling stays disabled until the app enables that lifecycle.

Two supervised Windows starts verified owner and Origin checks, delivery to two streams, rejection above the eight-stream limit, and capacity recovering after clients disconnected. Cursor replay delivered notifications written during disconnect in committed order. PostgreSQL retained notification history and read state across API and database restart. History clearing also passed against the disposable profile. The Express and desktop Next.js production builds passed, as did changed-file ESLint.

A hidden Electron window rendered a notification toast from the real Next.js, Express, and PostgreSQL stage using the owner session cookie. The disposable renderer harness omitted embedding startup and allowed a longer API readiness wait after separate model and API startup timeouts. The app supervisor still uses its original timeout. Cold-start performance and live website Redis regression remain open.
