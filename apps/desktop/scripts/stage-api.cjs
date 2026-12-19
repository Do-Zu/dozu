// Lays out the Local Service as the packaged app ships it (<resources>/api): its built code and its
// production dependencies only, at the versions in pnpm-lock.yaml, without what Windows x64 cannot use.
//   pnpm --filter dozu-desktop package     (needs ../api/dist from the api-services build)
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const here = path.resolve(__dirname, '..');
const api = path.resolve(here, '..', 'api');
const deploy = path.join(here, '.package', 'deploy');
const out = path.join(here, '.package', 'api');

if (!fs.existsSync(path.join(api, 'dist', 'index.js'))) {
    console.error('apps/api/dist is missing. Run: pnpm exec turbo run build --filter=dozu-desktop');
    process.exit(1);
}
const pnpm = process.env.npm_execpath;
if (!pnpm) {
    console.error('Run this through pnpm: pnpm --filter dozu-desktop package');
    process.exit(1);
}
const script = /\.[cm]?js$/.test(pnpm);

fs.rmSync(deploy, { recursive: true, force: true });
fs.rmSync(out, { recursive: true, force: true });
// inject-workspace-packages makes `deploy` install from the shared lockfile (--legacy resolves anew).
// hoisted gives a flat node_modules with no links, which can be copied into the app.
const run = spawnSync(
    script ? process.execPath : pnpm,
    [...(script ? [pnpm] : []), '--config.inject-workspace-packages=true', '--config.node-linker=hoisted', '--filter', 'api-services', 'deploy', '--prod', deploy],
    { cwd: here, stdio: 'inherit' },
);
if (run.status !== 0) process.exit(run.status ?? 1);

fs.mkdirSync(out, { recursive: true });
fs.renameSync(path.join(deploy, 'node_modules'), path.join(out, 'node_modules'));
fs.copyFileSync(path.join(api, 'package.json'), path.join(out, 'package.json'));
fs.cpSync(path.join(api, 'dist'), path.join(out, 'dist'), { recursive: true });
fs.rmSync(deploy, { recursive: true, force: true });

const modules = path.join(out, 'node_modules');
// onnxruntime-node carries a binary for every platform
const onnx = path.join(modules, 'onnxruntime-node', 'bin', 'napi-v6');
for (const unused of ['darwin', 'linux', path.join('win32', 'arm64')]) {
    fs.rmSync(path.join(onnx, unused), { recursive: true, force: true });
}
// the Copilot runtime program ships once, at <resources>/copilot (stage-copilot-runtime.cjs, ADR 0011)
const microsoft = path.join(modules, '@microsoft');
for (const name of fs.readdirSync(microsoft)) {
    if (name.startsWith('copilot-sdk-')) fs.rmSync(path.join(microsoft, name), { recursive: true, force: true });
}
console.log(`[stage-api] Local Service -> ${out}`);
