# Windows desktop web packaging (#23)

Windows setup stages the desktop build of the existing Next.js application under `web`. The stage includes the standalone server, traced dependencies, browser assets, fonts, and public resources. The installer places ordinary files and directories so the renderer can start from a different path without the build workspace or its pnpm store.

```mermaid
flowchart TD
  N[Build Next.js with the desktop profile] --> T[Read standalone output and dependency trace]
  T --> V[Verify each traced package and dependency link]
  V --> C[Copy packages into stage web node_modules]
  V --> A[Copy standalone server and browser assets]
  C --> S[Relocate the renderer and run it with bundled Node]
  A --> S
  S --> D[Verify discovery, localized pages, and owner session in Electron]
```

Run from the Windows build workspace with the pinned toolchain. Choose a new destination outside the Next.js source directory, under an existing workspace parent.

```powershell
$env:NEXT_PUBLIC_DOZU_BUILD_PROFILE = 'desktop'
pnpm --filter dozu-ui-service build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
New-Item -ItemType Directory -Force .\planning\runtime-manifests\.runs | Out-Null
node tooling/package-desktop-web.cjs .\planning\runtime-manifests\.runs\web
```

The packager checks the current standalone dependency layout before putting traced packages in one `node_modules` directory. It fails on conflicting package locations or links whose target differs from the selected package. It copies Next.js static output and `public` into the standalone app's directory, where the generated server looks for them. Use `web/apps/web/server.js` as the supervisor entry point. Desktop renders original images directly, so it needs neither the standalone optimizer's native `sharp` dependency nor its image cache. The website retains its existing image settings and packaging command. [Next.js standalone output](https://nextjs.org/docs/14/pages/api-reference/next-config-js/output)

## Windows developer verification

The desktop production build yielded a 56.4 MB renderer artifact with 18 traced packages. Two full-stack runs passed with the relocated renderer and API. Both service loaders were restricted to their deployed directories. Both locales, the public animation asset, uploads, generation, and Vietnamese embedding passed. Electron loaded local browser assets and rendered a notification from the authenticated API while its browser requests to external origins were blocked. The restart replayed the saved generation result and both runs closed their PostgreSQL clusters cleanly.

Service readiness took 27.3 seconds from supervisor start with a fresh database and 18.4 seconds after restart. Every renderer file matched a pristine package by SHA-256 after the two runs. Windows installer assembly, signed resource validation, and clean-machine benchmarks remain open.
