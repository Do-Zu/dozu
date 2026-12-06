# Remove Redis

Redis is removed from Dozu. A Desktop App must start reliably on a Learner's machine without a separate Redis server, and there is no good redistributable Redis for Windows; Dozu already needs a database, so queues, state and caching should not depend on a second data server. What replaces each Redis use (job queue, cache, and anything else) is decided in the architecture work.
