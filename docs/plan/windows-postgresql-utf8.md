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

## API migration and repository follow-up

A second disposable PostgreSQL cluster used the same UTF-8 manifest approach. The probe invoked the actual `migrateDesktopSchema` function, local owner repository, upload service, and desktop embedding repository under Node.js on the Windows developer host.

| Check | Observed result |
| --- | --- |
| Fresh database | All four migration ledger entries committed and the local owner was created. |
| Upload and embedding write | The upload service recorded an owned file from the Unicode data root. PostgreSQL accepted one 384-value fixture embedding. |
| Restart and reapply | Restarted PostgreSQL, reran migrations and retrieved the same owner ID, file metadata and embedding. The fixture returned a cosine score of 1. |
| Owner isolation | A different owner ID could neither retrieve the file metadata nor see a similarity match. |
| Failed migration | With a conflicting `local_upload` table in a second disposable database, migrations rolled back and left only the fixture table. |
| Dependencies | The database had no pgvector extension installed. |

The probe exercised repository calls and transactional migrations. Windows installer startup, real embedding retrieval quality and performance, browser authentication, and file streaming still require integration evidence. Release work also needs a reproducible PostgreSQL build with the UTF-8 manifest, reviewed provenance and signing, protected temporary credentials, and clean Windows 10 and 11 runs.
