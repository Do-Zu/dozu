# Extension-free desktop embedding storage (#29)

Desktop stores normalized 384-value embeddings in a PostgreSQL `real[]` column. Express validates the shape, finite values, and nonzero magnitude before inserting rows. A desktop startup migration creates the table and its topic index after applying the base schema. The website keeps its pgvector storage and search.

```mermaid
flowchart LR
  A[Desktop study topic] --> E[Authenticated loopback FastAPI inference]
  E --> V[Validate and normalize the embedding]
  V --> D[(Local PostgreSQL real array)]
  Q[Authenticated topic query] --> E
  Q --> O[Select only the owner's topic]
  O --> D
  D --> R[Rank by cosine similarity and stable ID]
```

Search computes the dot product between unit vectors, clamps rounding drift to the cosine range, and uses the row ID to break ties. It returns at most 100 matches and scans the selected topic to rank them. Desktop Express uses the same authenticated FastAPI client for PDF, YouTube, and text query embeddings.

The desktop migration ledger applies the generated [base schema](../../apps/api/desktop-schema/000-base.sql) before creating this table and `local_upload`. Existing website vectors and historical migrations remain in their current format.

The [Windows repository probe](windows-postgresql-utf8.md#api-migration-and-repository-follow-up) verified a fixture embedding and wrong-owner filtering after a PostgreSQL restart without pgvector. Remaining verification includes malformed input, score comparisons, English/Vietnamese retrieval quality, and large-topic latency and memory on the Windows v1 hardware baseline.
