# Windows desktop startup (#28)

The managed supervisor starts PostgreSQL and the embedding worker before Express. Once the database process starts, its listener check overlaps embedding startup. Express and Next.js then start together. Express still waits for PostgreSQL and embedding, and Electron still verifies both local endpoints and installs the owner session before opening the study window.

```mermaid
flowchart TD
  P[Prepare local PostgreSQL cluster and start PostgreSQL] --> D[Verify PostgreSQL readiness]
  P --> E[Start embedding worker and verify model readiness]
  D --> R[Prepare local provider storage key]
  E --> R
  R --> A[Start and probe Express]
  R --> W[Start and probe Next.js]
  A --> S[Verify endpoints and install owner session]
  W --> S
  S --> U[Load and show study window]
```

Every service retains its listener ownership and readiness probes. Shutdown continues in reverse process start order, with Express and Next.js stopped before the worker and database. A failed readiness check stops the managed runtime before Electron opens the study window.

Measure the packaged executable from process launch to study-window display for diagnostics. Release acceptance measures an interactive UI and full backend readiness on the required Windows x64 hardware. Repeat with a fresh profile, after restart, and on clean installed systems. [Platform targets](../../planning/platform-support.md)

## Development measurements

On Windows 11 Pro (`10.0.26300`), a Core i5-13400F with 10 physical cores and 34.1 GB of reported memory opened the rebuilt packaged study window in 24.0 s with a fresh profile and 18.8 s after restart. The launcher found all four owned local services, checked Express health and the Vietnamese home page, and shut down cleanly. The database cluster identifier and DPAPI-wrapped provider key persisted across restart.

The prior packaged development run showed a window in 23.6 s and 19.6 s. One run per condition gives no reliable speedup estimate, and window display alone cannot certify UI interactivity. Both fresh-profile measurements exceeded the 15 s cold UI target even at the window-display milestone. Profile the PostgreSQL initialization, embedding warmup, and renderer load separately before further startup changes. Clean-machine and minimum-device acceptance remain open.
