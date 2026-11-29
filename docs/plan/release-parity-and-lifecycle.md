# Release parity, installers, upgrades, and data lifecycle plan (#16, #21, #22, #23, #24, #25, #26, #36, #45)

Status: release plan only. Component experiments and planning documents are not clean-machine or end-to-end release evidence.

## Prerequisites

- Managed local stack and clean first boot from #28/#33/#38.
- Completed desktop capability, storage, API-origin, and feature workflow steps.
- Reviewed resource manifests, signing identities, native runtime licenses, and OS-specific installer plans.
- Full-app backup/restore #35 is deferred beyond v1; data-safe in-place migrations and uninstall Keep/Delete remain required.

## Release flow

```mermaid
flowchart LR
  SRC[Versioned monorepo sources] --> BUILD[Reproducible target build]
  BUILD --> AUDIT[Dependency, license, checksum, secret audit]
  AUDIT --> SIGN[Sign target artifacts]
  SIGN --> CLEAN[Install on clean supported host]
  CLEAN --> PARITY[Run retained feature and website regressions]
  PARITY --> UPGRADE[Test restartable data-safe migration]
  UPGRADE --> REMOVE{Uninstall choice}
  REMOVE -->|Keep| K[Leave owned local data]
  REMOVE -->|Delete| D[Stop services; delete owned data and scoped credentials]
  K --> EVIDENCE[Publish per-OS evidence and release decision]
  D --> EVIDENCE
```

## Implementation sequence

1. Produce deterministic Windows x64 artifacts from reviewed sources and resource manifests; include required local frontend, API, database, Python/model, and media/conversion resources.
2. Sign packages and verify signatures/checksums before installation. Keep mutable user data separate from immutable installed resources.
3. Install on clean Windows 10 22H2 and Windows 11 x64 machines without developer runtimes or first-launch downloads.
4. Exercise personal owner flows, all included pages/features, real retained internet providers, media/PDF, files, realtime, schedules, and failure states; verify website pages and integrations independently.
5. Upgrade a populated profile using reviewed/restartable migrations. On failure preserve user records and report the recovery state. Do not ship a user-facing full-app backup/restore flow in v1.
6. Test uninstall Keep and Delete choices, owned-process shutdown, canonical ownership boundaries, credential cleanup, and partial-failure reporting.
7. Publish artifacts, checksums, OS/CPU/resource measurements, feature evidence, known limits, and explicit supported targets. Add macOS/Linux only after equivalent native runs.

## Acceptance evidence

- Supported-host installer, launch, update, restart, uninstall, signature, and clean-room logs are attached to the owning issues.
- Feature inventory demonstrates preserved desktop scope and unchanged website behavior, including error/retry/network-provider states.
- Data survives supported upgrades and Keep uninstall; Delete removes every manifest-owned path and scoped credential while leaving external user paths untouched.
- Measured installer size, installed size, memory, startup, processing peaks, and disk requirements meet the accepted platform contract.
- Every unrun OS/architecture remains explicitly unsupported; cross-build output is not treated as native proof.

## Unresolved decisions

- Windows installer format, update channel, and signing identity are release choices that need verified distribution setup.
- macOS signing/notarization and Linux package targets remain future work after Windows v1.
- Final parity scope follows the user's desktop exclusions; website coverage remains complete.
