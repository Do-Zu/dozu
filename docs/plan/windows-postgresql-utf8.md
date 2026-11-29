# PostgreSQL Unicode path verification (#29, #38)

The unmodified PostgreSQL 17.12 candidate could read an ASCII relative password filename from a Vietnamese working directory. Its PostgreSQL child failed when the absolute data path was converted through the legacy Windows code page.

For the next probe, the Windows SDK manifest tool embedded a process UTF-8 code page declaration in disposable copies of `initdb.exe`, `postgres.exe`, and `pg_ctl.exe`. Each source executable matched the existing Windows PE inventory before modification. The original staged PostgreSQL binaries were left intact. [Microsoft application manifest reference](https://learn.microsoft.com/en-us/windows/win32/sbscs/application-manifests#activecodepage)

```mermaid
flowchart TD
  A[Hash-check PostgreSQL 17.12 candidate tools] --> B[Embed UTF-8 manifests in disposable copies]
  B --> C[Initialize using absolute Vietnamese password and cluster paths]
  C --> D[Start on loopback and apply desktop baseline SQL]
  D --> R[Stop and restart the same cluster]
  R --> V[Verify 71 tables and no pgvector]
```

The Windows developer host used a Vietnamese path with spaces for the cluster, password file, and PostgreSQL log. Initialization with SCRAM and disk sync succeeded. PostgreSQL started on loopback, accepted the baseline SQL in one transaction, and preserved all 71 tables and the cluster identifier across a clean restart. The database did not have pgvector installed. The probe stopped PostgreSQL and removed the disposable cluster.

The first baseline application revealed that Drizzle emitted a foreign key to `anki_settings(anki_setting_id, user_id)` before creating its unique index. The generator now places unique indexes before adding foreign keys. The corrected baseline applied successfully.

This evidence covers the baseline SQL and native Unicode cluster lifecycle on one Windows host. The release needs a reproducible PostgreSQL build with the UTF-8 manifest, reviewed provenance and signing, and clean Windows 10 and Windows 11 runs. The supervisor still has to protect temporary credentials with verified ACLs and run the full API migrations and owner bootstrap.
