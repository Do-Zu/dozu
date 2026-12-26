// `pnpm dev` for the Desktop App: compile the main process, build the Local Service, then open Electron.
// The UI comes from ui/ (node scripts/build-ui.cjs) or, for live editing, from a running
// `pnpm dev:web` via DOZU_UI_URL=http://localhost:3000 (its origin is added to the Local Service CORS).
const { spawnSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const tsc = spawnSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', 'tsconfig.json'], { cwd: root, stdio: 'inherit' });
if (tsc.status !== 0) process.exit(tsc.status || 1);

// The Local Service is a package of its own. An apps/api/dist from before the last pull still starts, but lacks the
// endpoints the newer UI calls, so it is built every time. DOZU_API_ENTRY names a build of your own: left as it is.
if (!process.env.DOZU_API_ENTRY) {
    const build = spawnSync('pnpm run build', { cwd: path.resolve(root, '..', 'api'), stdio: 'inherit', shell: true });
    if (build.status !== 0) process.exit(build.status || 1);
}

const apiEntry = process.env.DOZU_API_ENTRY || path.resolve(root, '..', 'api', 'dist', 'index.js');
if (!fs.existsSync(apiEntry)) {
    console.error(`Local Service is not built (${apiEntry}). Run: pnpm --filter api-services build`);
    process.exit(1);
}
if (!process.env.DOZU_UI_URL && !fs.existsSync(path.join(root, 'ui', '404.html'))) {
    console.error('No UI to show. Run `pnpm --filter dozu-desktop build:ui`, or start the web dev server and set DOZU_UI_URL=http://localhost:3000');
    process.exit(1);
}
const child = spawn(require('electron'), ['.'], { cwd: root, stdio: 'inherit', env: { ...process.env } });
child.on('exit', (code) => process.exit(code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill());
