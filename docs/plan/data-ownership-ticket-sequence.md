# Data ownership ticket sequence

Updated: 2026-11-29

This plan separates the ownership contract from the desktop host, service supervisor, installer, and uninstall code that consume it. The split assigns implementation work; it does not remove any accepted Windows v1 requirement.

## Requirements retained for Windows v1

- Keep mutable Do-Zu data under the current user's Windows Local AppData root, with installed resources separate and immutable.
- Cover database/WAL, files, progress/settings/jobs, browser session data, logs, cache/temp, model overrides, credentials, and update staging in the ownership manifest.
- Apply canonical containment, traversal, and symlink/reparse-point checks at API and embedding file-use boundaries while preserving website path behavior.
- Distinguish app-owned paths from user-selected imports/exports and unrelated data.
- Show the actual storage location and usage; provide a machine-readable cleanup manifest.
- Create and verify a per-user Windows DACL before starting child services; pass one canonical data root through the local stack.
- Offer uninstall Keep/Delete and preserve external user files. Full-app backup/restore is deferred beyond v1 (#35).
- Verify the integrated path, ACL, upgrade, and uninstall behavior in the packaged Windows app. macOS/Linux remain later native expansion targets.

## Ticket ownership

| Issue | Owns | Depends on / output |
| --- | --- | --- |
| [#34](https://github.com/Do-Zu/dozu/issues/34) | Data-root contract, path ownership inventory, machine-readable manifest, and Express/FastAPI service-side path guards. | Output consumed by #12, #28, #29, and #36. Direct native/package acceptance is not claimed from helper mocks. |
| [#38](https://github.com/Do-Zu/dozu/issues/38) | Verified Windows runtime, native binary, resource, checksum, and license assembly. | Runs in parallel with the #34 contract work; #29 needs both. |
| [#12](https://github.com/Do-Zu/dozu/issues/12) | Resolve current-user Local AppData before Electron readiness; set userData/sessionData; expose actual data location and storage usage through a narrow host interface. | Depends on #11, #4, and the #34 path contract. Website browser storage remains unchanged. |
| [#29](https://github.com/Do-Zu/dozu/issues/29) | Provision per-user PostgreSQL and its database files under the contract root. | Depends on #34 and #38. |
| [#28](https://github.com/Do-Zu/dozu/issues/28) | Create the canonical data root, apply and verify its Windows DACL before child startup, and pass the same root to PostgreSQL, API, embedding, logs, cache, and temp. | Depends on #12, #29, #40, #8, and the #34 contract. |
| [#36](https://github.com/Do-Zu/dozu/issues/36) | Implement uninstall Keep/Delete by stopping owned services and consuming the #34 manifest; delete only owned data and scoped credentials. | Depends on #23, #28, #34, and #31. No v1 backup directory is included. |
| [#23](https://github.com/Do-Zu/dozu/issues/23) | Build the self-contained installer and supply packaged lifecycle hooks/resources. | Windows package input to #22 and #36. |
| [#22](https://github.com/Do-Zu/dozu/issues/22) | Verify real packaged Windows path/reparse behavior, ACL isolation, data-safe upgrades, Keep/Delete, and website regressions. | Integrated acceptance after the local stack and installer gates are available. |

## Dependency flow

```mermaid
flowchart TD
  R["#34: root/ownership contract<br/>manifest + API/FastAPI guards"]
  B["#38: verified Windows runtimes<br/>binaries + resources"]
  H["#12: Electron Local AppData<br/>userData/sessionData + storage UI"]
  DB["#29: per-user PostgreSQL<br/>under the data root"]
  S["#28: canonical root + Windows DACL<br/>before service startup"]
  I["#23: self-contained installer"]
  C["#36: Keep/Delete consumes manifest"]
  V["#22: packaged Windows and website acceptance"]

  R --> H
  H --> S
  R --> DB
  B --> DB
  DB --> S
  R --> C
  S --> C
  I --> C
  I --> V
  S --> V
  C --> V
```

## Evidence gates

- **#34 contract/service gate:** reconcile all retained file sinks with the manifest; verify desktop-mode containment and website-mode compatibility. The current Windows smoke accepted a normal directory and rejected a missing path at `CreateFileW` (error 2). Stubbed Koffi branches rejected a synthetic reparse attribute and a metadata-query error (5), closing the handle once. These mocks verify helper branching only.
- **#12/#28 host gate:** prove `userData` and `sessionData` use the current user's Local AppData root; inspect the applied DACL; verify the same canonical root is passed to all child services before startup.
- **#22/#23 package gate:** test real junction/reparse rejection, traversal, Unicode and spaces, installed-resource immutability, clean Windows users, and data-root boundaries in packaged builds. Confirm a second OS user cannot read the first user's data.
- **#36 lifecycle gate:** test Keep and Delete on Windows x64 v1, including cancellation, restart/reinstall, locked files, scoped credentials, and preservation of external exports. Add macOS/Linux runs only as those platforms become supported.

## Current status and next action

As of 2026-11-29, #34 is In Progress/P0/M. Its direct Windows Node/Koffi evidence is developer-host only; fixture creation was denied, so real junction detection, native query failure, packaged behavior, DACL enforcement, user isolation, and same-user replacement races remain unverified. Keep these release gates open. Advance #34's contract and service-side implementation while #38 continues independently; then #29 can begin once both inputs are ready. Do not close #34 or #22 on documentation or mocked native responses alone.
