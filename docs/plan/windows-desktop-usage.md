# Windows desktop feature and provider usage (#54)

```mermaid
flowchart TD
  U[Local owner request] --> F{Requested operation}
  F -->|Create topic| T[Insert the topic and increment lifetime usage in one transaction]
  F -->|Generate or stream| Q[Reserve owner and model quota for the current UTC minute and day]
  Q -->|Quota available| C[Increment owner generation usage in the same statement]
  C --> P[Send the configured provider request]
  Q -->|Limit reached| E[Return generation error without a provider call]
  T --> S[Return the committed topic]
```

The website's subscription middleware currently guards topic creation and the queued generation route. It uses `feature_usage` Redis keys scoped by user, feature and calendar interval, and its check path also includes the plan ID. Daily, Monday-based weekly, monthly and yearly keys expire at the local calendar boundary. The website's lifetime keys have no expiry. Redis increments precede a deferred `user_feature_usage` database write. The website path retains those behaviors.

Desktop topic creation has no subscription requirement or feature cap. It records the cumulative number of personal topics created by the local owner. The topic insert and its usage increment commit together. The desktop queued and immediate generation routes reserve both provider windows atomically. They use PostgreSQL time, with UTC minute and day buckets keyed by owner, configured API key and model. A rejected reservation increments neither window nor feature usage. Each admitted outbound attempt increments the owner's daily generation count, including a request the provider later rejects.

Migration `006` assigns existing generation quota rows to the local owner. It initializes the topic counter from existing personal topics and the generation totals from the latest day bucket available for each provider key and model. Earlier deleted topics and older provider totals were outside the data retained by the preceding schema. New topic counts have no expiry. Daily usage stays available as a local record and the next UTC day uses a separate key. The active provider quota row carries the newest counters.

The shared legacy LLM provider code also uses `llm:rpm` and `llm:rpd` Redis counters and a separate `llm:rate_limit` cooldown key with a one-hour TTL. Desktop v3 generation uses the PostgreSQL path above. Provider cooldown and legacy LLM compatibility are tracked in [#55](https://github.com/Do-Zu/dozu/issues/55).

Two supervised Windows development starts verified eight concurrent topic writes and eight counter increments. With both provider limits set to two, two of six concurrent requests reached the loopback model fixture. Making the usage table unavailable rolled back a topic insert and a provider reservation. A committed counter survived restart. Seeding the previous UTC buckets exercised rollover without changing the machine clock. API build and changed-file lint passed. Live website Redis regression is still open.

A separate supervised upgrade started from the preceding migration set and populated its topics and provider quota table. Migration `006` preserved the existing topic, assigned its initial lifetime count, attached the existing quota row to the local owner, and carried its seven requests into the matching daily usage bucket.
