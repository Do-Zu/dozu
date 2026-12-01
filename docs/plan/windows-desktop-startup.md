# Windows desktop startup (#28)

The managed supervisor starts embedding warmup and prepares PostgreSQL in parallel. Express and Next.js start together after both services pass their readiness checks. Electron verifies both local endpoints and installs the owner session before opening the study window.

```mermaid
flowchart TD
  L[Allocate local ports and validate runtime paths] --> P[Prepare local PostgreSQL cluster and start PostgreSQL]
  P --> D[Verify PostgreSQL readiness]
  L --> E[Start embedding worker and verify model readiness]
  D --> R[Prepare local provider storage key]
  E --> R
  R --> A[Start and probe Express]
  R --> W[Start and probe Next.js]
  A --> S[Verify endpoints and install owner session]
  W --> S
  S --> U[Load and show study window]
```

Every service retains its listener ownership and readiness probes. Shutdown stops Express and Next.js before the worker and database. If PostgreSQL fails to shut down gracefully, the supervisor leaves its process intact, stops embedding, and reports the database failure. A failed readiness check stops the managed runtime before Electron opens the study window.

Measure the packaged executable from process launch to study-window display for diagnostics. Release acceptance measures an interactive UI and full backend readiness on the required Windows x64 hardware. Repeat with a fresh profile, after restart, and on clean installed systems. [Platform targets](../../planning/platform-support.md)

## Development measurements

On Windows 11 Pro (`10.0.26300`), a Core i5-13400F with 10 physical cores and 34.1 GB of reported memory opened the rebuilt packaged study window in 24.0 s with a fresh profile and 18.8 s after restart. The launcher found all four owned local services, checked Express health and the Vietnamese home page, and shut down cleanly. The database cluster identifier and DPAPI-wrapped provider key persisted across restart.

The prior packaged development run showed a window in 23.6 s and 19.6 s. The similar timings justified measuring individual startup phases before changing the order again.

Temporary instrumentation in the staged Electron process logged phase names and monotonic elapsed times. The packaged launch probe verified service ownership, Express health, the Vietnamese home page, clean shutdown, and persistence across restart. The timing marks were removed from the stage after both runs. Window display is a diagnostic milestone. Clean-machine and minimum-device acceptance still require measuring UI interactivity and full readiness separately.

| Phase measured inside Electron | Earlier fresh profile | Overlapped fresh profile | Earlier restart | Overlapped restart |
| --- | ---: | ---: | ---: | ---: |
| Database preparation duration | 4.74 s | 4.15 s | 0.60 s | 0.60 s |
| Embedding start to healthy duration | 13.63 s | 14.32 s | 13.98 s | 13.46 s |
| All services ready, elapsed | 22.97 s | 18.94 s | 18.64 s | 17.66 s |
| Owner session and window load duration after services are ready | 0.48 s | 0.51 s | 0.39 s | 0.43 s |
| Study window shown, elapsed | 23.44 s | 19.45 s | 19.03 s | 18.09 s |

On this host, overlapping database preparation and embedding warmup brought fresh-profile window display about 4 seconds earlier. Embedding warmup remains the longest phase. The fresh-profile window still exceeded 15 seconds and the restart still exceeded the warm UI target. The next design to evaluate is opening the study workspace after owner data is available while keeping embedding-dependent requests and recovered jobs gated until the model passes its real inference probe.
