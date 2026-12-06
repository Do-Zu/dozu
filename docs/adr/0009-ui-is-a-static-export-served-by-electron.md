# The Desktop App's UI is a Next static export served by Electron

The Desktop App loads the UI from files: `next build` with `output: 'export'`, served by the Electron main process through a custom `app://` protocol handler, with no Next server at runtime. This was proven by building the UI, launching Electron and driving it with a scripted check (17 of 17 checks passed): refreshing `/en/topics/42` and `/vi/topics/42` works, the language switcher moves between `/en/...` and `/vi/...`, and images render with no optimizer. It removes a process, a port and the Next standalone dependency tracing from every launch. The Next standalone server stays as the fallback if an export blocker appears. Prototype and numbers: `planning/desktop/prototypes/static-export/FINDINGS.md`.

## Considered Options

- Next standalone server in a utility process: needs no UI rework, but adds a supervised process and a port, and its module closure must be traced and staged again after every build.
- Query-string ids (`?id=42`) instead of path ids: works with no protocol handler, but rewrites every link and the `ROUTES` helpers; the placeholder shell approach changed none of them.

## Consequences

- Dynamic routes are prerendered once with the placeholder id `_` (a server layout in each dynamic segment exports `generateStaticParams`). The protocol handler serves that shell, and its RSC `.txt` payload, for any real id. Components must read ids from the URL, not from Next's `useParams`, which returns `_`; the prototype swaps in a `useParams` shim that reads `usePathname()`.
- `middleware.ts` does not run in an export. The protocol handler replaces it: it redirects `/` and any path without a locale prefix to `/<locale>/...`, because most links in the code are locale-less (`ROUTES.HOME` is `/home`). The Learner's locale must be stored where the handler can read it.
- `next/image` runs with `images.unoptimized`. Remote images (Cloudinary, Unsplash) still need the internet; the Desktop App has to bundle the ones it needs.
- The renderer origin is `app://dozu`, so the Local Service must allow that origin in CORS, and the API address cannot be baked in at build time because the port is chosen at launch.
- The pages that do not ship are removed from the build; shared code they leave behind must still type-check.
- Revisit the standalone server if a shipped page needs server rendering, if the shell approach produces hydration errors on a real page, or if a Next upgrade changes the export or RSC payload paths the handler relies on.
