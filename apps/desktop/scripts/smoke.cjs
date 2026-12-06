// End-to-end check of the scaffold against the real app: compiles, then launches Electron
// three times (normal, failing Local Service, second instance) and prints what each proved.
//   node scripts/smoke.cjs        (needs ui/ from build-ui.cjs and ../api/dist from api-services build)
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..');
const electron = require('electron');
const run = spawnSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', 'tsconfig.json'], { cwd: root, stdio: 'inherit' });
if (run.status !== 0) process.exit(1);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-smoke-'));
// a Unicode folder, as on a machine whose user name has Vietnamese letters
const unicodeDir = (name) => path.join(tmp, `Nguyễn Văn Ánh ${name} ✓`, 'Dozu');
const launch = (env) => new Promise((resolve) => {
    const out = [];
    const child = spawn(electron, ['.'], { cwd: root, env: { ...process.env, DOZU_SMOKE: '1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (d) => out.push(String(d)));
    child.stderr.on('data', (d) => out.push(String(d)));
    const timer = setTimeout(() => child.kill(), 120000);
    child.on('exit', (code) => { clearTimeout(timer); resolve({ code, output: out.join(''), child }); });
    launch.last = child;
});
const net = require('net');
const portOpen = (port) => new Promise((res) => { const c = net.connect(port, '127.0.0.1'); c.on('connect', () => { c.destroy(); res(true); }); c.on('error', () => res(false)); });
const lines = (o) => o.split(/\r?\n/).filter((l) => l.startsWith('[smoke]'));

(async () => {
    let failed = 0;
    const report = (title, r) => {
        console.log(`\n=== ${title} (exit ${r.code}) ===`);
        for (const l of lines(r.output)) console.log(l);
        if (r.code !== 0) failed++;
    };

    const dirA = unicodeDir('normal');
    report('normal start, runtime API base, CORS, locale, restart', await launch({ DOZU_DATA_DIR: dirA, DOZU_SMOKE_OUT: path.join(tmp, 'a.json') }));
    const { port } = JSON.parse(fs.readFileSync(path.join(tmp, 'a.json'), 'utf8'));
    const open = await portOpen(port);
    console.log(`[smoke] ${open ? 'FAIL' : 'PASS'} Local Service stopped when the app quit :: port ${port} ${open ? 'still accepts connections' : 'is closed'}`);
    if (open) failed++;

    const bad = path.join(tmp, 'broken-service.cjs');
    fs.writeFileSync(bad, "console.error('boom: cannot start'); process.exit(1);\n");
    report('Local Service fails to start -> clear error page', await launch({ DOZU_DATA_DIR: unicodeDir('failure'), DOZU_API_ENTRY: bad, DOZU_SMOKE_SCENARIO: 'failure', DOZU_SMOKE_FAST: '1', DOZU_SMOKE_OUT: path.join(tmp, 'b.json') }));

    const dirC = unicodeDir('single');
    const first = launch({ DOZU_DATA_DIR: dirC, DOZU_SMOKE_SCENARIO: 'hold', DOZU_SMOKE_OUT: path.join(tmp, 'c.json') });
    const firstChild = launch.last;
    await new Promise((r) => { const t = setInterval(() => { try { if (fs.readFileSync(path.join(dirC, 'logs', 'desktop.log'), 'utf8').includes('state=ready')) { clearInterval(t); r(); } } catch {} }, 300); });
    const t0 = Date.now();
    const second = await launch({ DOZU_DATA_DIR: dirC, DOZU_SMOKE_SCENARIO: 'hold' });
    console.log(`\n=== second launch with the same data dir: exit ${second.code} after ${Date.now() - t0} ms (must be 0, quick) ===`);
    if (second.code !== 0 || Date.now() - t0 > 15000) failed++;
    report('single-instance lock', await first);
    void firstChild;

    console.log(failed ? `\nSMOKE FAILED (${failed} scenario(s))` : '\nSMOKE PASSED');
    fs.rmSync(tmp, { recursive: true, force: true });
    process.exit(failed ? 1 : 0);
})();
