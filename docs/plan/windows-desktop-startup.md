# Windows desktop startup (#28)

The managed supervisor starts Next.js and embedding warmup while preparing PostgreSQL. Express starts after PostgreSQL passes its readiness check. Electron verifies both endpoints and installs the owner session before opening the study window. The owner can use local study features that do not need embeddings while the model loads.

```mermaid
flowchart TD
  L[Allocate local ports and validate runtime paths] --> P[Prepare local PostgreSQL cluster and start PostgreSQL]
  P --> D[Verify PostgreSQL readiness]
  L --> E[Start embedding worker and verify model readiness]
  D --> R[Prepare local provider storage key]
  R --> A[Start and probe Express]
  L --> W[Start and probe Next.js]
  A --> S[Verify endpoints and install owner session]
  W --> S
  S --> U[Load and show study window]
  E --> M[Send embedding readiness over private process IPC]
  A --> M
  M --> Q[Accept embedding requests]
```

Every service retains its listener ownership and readiness probes. The host enables embedding requests after it verifies ownership of the loopback listener and receives a successful authenticated model health response. Until then, semantic search and ingestion return a retryable HTTP 503. Ingestion checks readiness before writing the resource record. The desktop generation queue can recover independently because its jobs already carry their input text and call the configured generation provider directly.

Shutdown stops processes in reverse start order. If PostgreSQL fails to shut down gracefully, the supervisor leaves its process intact, stops the remaining services, and reports the database failure. Failure before workspace readiness stops startup. A model readiness failure after the window opens stops the managed runtime and surfaces a startup error.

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

On this host, overlapping database preparation and embedding warmup brought fresh-profile window display about 4 seconds earlier. Embedding warmup remained the longest phase, so the next comparison moved embedding readiness off the workspace startup path.

| Separate readiness milestones on the same development host | Fresh profile | Restart |
| --- | ---: | ---: |
| Study window shown, elapsed in Electron | 10.64 s | 6.59 s |
| Embedding health and readiness handoff, elapsed in Electron | 15.65 s | 16.55 s |

The timed runs used the packaged executable and a disposable Local AppData profile. Both verified the owned local service processes, Express health, the Vietnamese home page, clean shutdown, and persistence of the cluster and wrapped provider key. A separate fresh-profile run created an owner topic before model readiness. Vietnamese semantic search and file input creation both returned HTTP 503 during warmup. The document endpoint confirmed no input was written, and semantic search returned HTTP 200 after the readiness handoff.

Fresh-profile window display is below the 15 s cold target on this host. The 6.59 s restart milestone remains above both warm targets. Release acceptance still requires measuring interaction in the renderer and reproducing both readiness times on the required Windows hardware with the installed build.

## Renderer navigation probe

A separate development run used Electron's renderer to click the home page's Progress button and checked that client-side navigation reached `/en/progress`. The elapsed time from Electron process start to navigation was 15.92 s with a fresh profile and 6.59 s after restart. The probe verifies that this button responded and changed the route. The progress page's complete data rendering was not timed. The fixture closed the app after navigation, so this run does not measure full embedding readiness. Both launches retained the database cluster and provider key and stopped PostgreSQL cleanly.

The fresh-profile navigation exceeded the 15 s target on this development host. Repeat the interaction and measure completed page rendering on the installed build and minimum hardware before accepting the performance requirement.

Starting Next.js during database preparation reduced the same fresh-profile route-change measurement from 15.92 s to 11.09 s in a subsequent single development run. The restart measurement was 6.50 s. Both runs verified owned services, local database and provider-key persistence, and clean PostgreSQL shutdown. These individual measurements do not establish repeatability or completed page rendering. The restart measurement remains above the warm target.
