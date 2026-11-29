# Windows desktop provider cooldowns (#55)

```mermaid
flowchart TD
  U[Owner generation request] --> Q[Verify active settings and reserve PostgreSQL quota]
  Q -->|Allowed| P[Contact the configured provider]
  Q -->|Cooldown active| W[Delay queued work or end the immediate stream]
  P -->|HTTP 429| C[Persist the Retry-After deadline]
  C --> R[Apply the existing retry policy]
  R --> Q
  W -->|Deadline reached| Q
  P -->|HTTP 401 or 403| F[Return a safe credential error]
```

Desktop v3 queued generation and immediate streaming share the PostgreSQL minute and day counters from [#54](https://github.com/Do-Zu/dozu/issues/54). Each reservation checks the local owner and the active default provider, model, and key. Provider and model identity come from the configured records. The reservation and the daily aggregate execute together. A cooldown rejection leaves both counts unchanged. The code resolves the selected credentials for each attempt. It stores only their database identifiers in quota and cooldown state.

HTTP 429 extends the stored deadline. The provider's `Retry-After` can be a delay in seconds or an HTTP date. A missing or invalid value uses one hour, matching the website's existing cooldown duration. Overlapping responses can extend a cooldown. Scheduled jobs use the recorded deadline to move back to delayed state while it is active. Time spent waiting on a known cooldown consumes no job attempt. An outbound HTTP 429 still consumes an attempt. Immediate streams return an error when admission is denied. Requests admitted before a credential change or the first rate-limit response may already be in flight. [HTTP Retry-After](https://www.rfc-editor.org/rfc/rfc9110.html#name-retry-after)

HTTP 401 and 403 end the affected queued job with a safe credential message. Network and other provider failures use the queue's normal retry policy. Provider error bodies and credentials stay out of job errors and server messages. Desktop stores the cooldown in PostgreSQL and reads it directly, so restart and expiry use the same source of truth. The existing provider settings table still stores the credential required to contact the provider. Its secure local storage is tracked in [#31](https://github.com/Do-Zu/dozu/issues/31).

The website retains its `llm:rpm` and `llm:rpd` counters, their 60-second and 24-hour Redis expiry, and its separate one-hour `llm:rate_limit` keys scoped to provider, model, and key. The desktop cooldown path applies to the v3 endpoints used by the renderer. The v1 routes expose legacy status and progress endpoints.

Two supervised Windows starts used a disposable PostgreSQL database and a loopback provider fixture. An HTTP 429 set a 75-second cooldown. The delayed job held its attempt count during the cooldown, an immediate stream was blocked after restart, and the queued job completed after expiry. The fixture also verified rejection of an inactive key without a provider call, terminal HTTP 401 handling after one attempt, and a safe failure after a disconnected response. The upstream fixture message was absent from responses and application logs. API production build and changed-file lint passed. Live external provider and website Redis verification remain open.
