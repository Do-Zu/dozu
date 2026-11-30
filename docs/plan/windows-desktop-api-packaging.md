# Windows desktop API packaging (#23, #28)

Package the compiled Express API, desktop migrations, license, and production Node dependencies in the installer stage. Windows uses an ordinary directory tree so the API can move to the installed resource path without retaining links to the monorepo or pnpm store.

```mermaid
flowchart TD
  L[Locked Windows x64 build workspace] --> B[Build Express]
  B --> P[Deploy API and production dependencies with pnpm]
  P --> V[Verify entry point, schema, and reparse-free tree]
  V --> R[Move API under the managed Windows stage]
  R --> E[Verify API loads modules only from its package]
  E --> W[Assemble the complete Windows installer]
```

From the Windows x64 build workspace, use the repository's pinned Node and pnpm versions. Choose a fresh staging directory named `api` beneath the managed runtime root.

```powershell
$stageApi = 'C:\path\to\stage\api'
pnpm --filter api-services build
pnpm --filter api-services --prod deploy --config.inject-workspace-packages=true --config.frozen-lockfile=true --config.package-import-method=copy --config.node-linker=hoisted $stageApi
```

The deployment creates a dedicated lockfile from the workspace lock. Use `--config.offline=true` when the build host's store contains every required package. Registry access to fill the build store belongs to the build host. The installed application starts the staged `dist/index.js` with bundled Node, using the staged `desktop-schema/000-base.sql` when initializing a fresh database. [pnpm deploy documentation](https://pnpm.io/10.x/cli/deploy)

Before assembly, verify both files are present and recursively reject symlinks, junctions, and other reparse points. Keep the package-specific lockfile for dependency review. Verify the Windows native `koffi` binding through a real upload flow, and confirm BullMQ resolves to 5.49.1 for the website and 6.7.6 for the desktop provider.

## Startup measurements

Two Windows developer launches before API relocation reached full service readiness in 24.5 seconds on a fresh disposable database and 20.1 seconds after restarting it. Express loaded modules in about 1.8 seconds on both runs. Route registration accounted for about 1.2 seconds of that time. Migrations took 0.37 seconds on the first launch and 0.05 seconds on restart.

The hoisted API package contained 342.6 MB of files and passed the reparse-point scan. After moving it, two full developer starts passed with the API loader restricted to the deployed tree. They verified both BullMQ versions, generation and restart replay, authenticated Vietnamese embedding, local upload and byte-for-byte readback, and both Next.js home locales. Service readiness took 28.9 seconds from supervisor start with a fresh database and 20.2 seconds with the existing database. An earlier diagnostic run with per-import profiling and repeated filesystem checks hit the API deadline. Startup repeatability, the remaining runtime artifacts, clean installer tests, and minimum-device benchmarks remain open.
