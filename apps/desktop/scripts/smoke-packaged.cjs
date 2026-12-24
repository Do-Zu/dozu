// Launches a packaged Dozu.exe through the app's own smoke scenario (src/smoke.ts): the UI loads, the Local
// Service starts and restarts, and the bundled model embeds text. The app folder is left as it was.
//   node scripts/smoke-packaged.cjs [app folder]
// Without a folder it uses .package/out/win-unpacked (from `pnpm --filter dozu-desktop package`); CI passes the
// folder the installer put the app in.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const here = path.resolve(__dirname, '..');
const unpacked = path.resolve(process.argv[2] ?? path.join(here, '.package', 'out', 'win-unpacked'));
const exe = path.join(unpacked, 'Dozu.exe');
if (!fs.existsSync(exe)) {
    console.error(`${exe} is missing. Run: pnpm --filter dozu-desktop package`);
    process.exit(1);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-packaged-'));
const report = path.join(tmp, 'smoke.json');
// The scenario compares embeddings with a test fixture that the app does not ship: lend it one.
const lent = path.join(unpacked, 'resources', 'api', 'src');
const fixture = path.join('embedding', '__tests__', 'fixtures', 'python-reference.json');
fs.mkdirSync(path.dirname(path.join(lent, fixture)), { recursive: true });
fs.copyFileSync(path.resolve(here, '..', 'api', 'src', fixture), path.join(lent, fixture));

// only what is in the package may be used: no path back into the checkout
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('DOZU_')));
const child = spawn(exe, [], {
    env: {
        ...env,
        DOZU_SMOKE: '1',
        DOZU_SMOKE_OUT: report,
        // a Unicode folder, as on a machine whose user name has Vietnamese letters
        DOZU_DATA_DIR: path.join(tmp, 'Nguyễn Văn Ánh ✓', 'Dozu'),
    },
    stdio: 'inherit',
});
const timer = setTimeout(() => {
    console.error('[smoke] the packaged app did not finish in 3 minutes');
    child.kill();
}, 180000);

child.on('exit', (code) => {
    clearTimeout(timer);
    fs.rmSync(lent, { recursive: true, force: true });
    let failed = code !== 0;
    if (!fs.existsSync(report)) failed = true;
    else {
        // a check skipped for want of model files means the package is incomplete
        const { skipped } = JSON.parse(fs.readFileSync(report, 'utf8'));
        if (skipped.some((s) => s.name.startsWith('embeddings:'))) failed = true;
    }
    console.log(failed ? `\nPACKAGED SMOKE FAILED (exit ${code})` : '\nPACKAGED SMOKE PASSED');
    try {
        fs.rmSync(tmp, { recursive: true, force: true });
    } catch {
        // a file still held by a process on its way out
    }
    process.exit(failed ? 1 : 0);
});
