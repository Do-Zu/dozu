// End-to-end proof, in real Electron, of ADR 0008's single owner of the database folder (issue #93):
//   1. two launches on one data folder -> only one opens the database, the second exits at once
//   2. a normal quit -> the database is closed, an exit backup exists, the lock file is gone
//   3. a hard kill of the whole app (no cleanup runs) -> the next launch takes over the stale lock, data intact
//   4. a damaged database folder -> the next launch restores the newest backup, row counts identical
// All under a Unicode path. Needs only `tsc` for the desktop app; the Local Service is a stand-in that uses
// the real apps/api database module.   node scripts/db-ownership-smoke.cjs
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..');
const electron = require('electron');
if (spawnSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', 'tsconfig.json'], { cwd: root, stdio: 'inherit' }).status !== 0) process.exit(1);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-owner-'));
const dataDir = path.join(tmp, 'Nguyễn Văn Ánh ✓', 'Dozu');
const service = path.join(root, 'test', 'fixtures', 'db-owner-service.cjs');
const logFile = path.join(dataDir, 'logs', 'desktop.log');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, what, evidence) => { console.log(`[owner-smoke] ${ok ? 'PASS' : 'FAIL'} ${what}${evidence !== undefined ? ' :: ' + evidence : ''}`); if (!ok) failed++; };
const logText = () => { try { return fs.readFileSync(logFile, 'utf8'); } catch { return ''; } };
const ownerLines = (since) => logText().slice(since).split(/\r?\n/).filter((l) => l.includes('[owner]') || l.includes('another Dozu instance')).map((l) => l.replace(/^\S+ /, ''));
const until = async (cond, ms = 90000) => { const t = Date.now(); while (!cond()) { if (Date.now() - t > ms) throw new Error('timed out'); await sleep(200); } };

function launch(extraEnv = {}) {
    const child = spawn(electron, ['.'], {
        cwd: root,
        env: { ...process.env, DOZU_DATA_DIR: dataDir, DOZU_API_ENTRY: service, DOZU_SMOKE: '1', DOZU_SMOKE_SCENARIO: 'hold', DOZU_BACKUP_INTERVAL_MS: '3600000', ...extraEnv },
        stdio: 'ignore',
    });
    const exited = new Promise((r) => child.on('exit', (code) => r(code)));
    return { child, exited };
}
const killTree = (pid) => spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore' });
const lockFile = path.join(dataDir, 'dozu.lock');
const backups = () => (fs.existsSync(path.join(dataDir, 'backups')) ? fs.readdirSync(path.join(dataDir, 'backups')) : []);
const topicsIn = (lines) => { const m = lines.join('\n').match(/topics=(\d+)/); return m ? Number(m[1]) : undefined; };

(async () => {
    console.log(`[owner-smoke] data folder: ${dataDir}`);

    // 1 + 2
    let mark = logText().length;
    const first = launch();
    await until(() => ownerLines(mark).some((l) => l.includes('opened pid=')));
    check(true, 'first launch opened the database', ownerLines(mark).find((l) => l.includes('opened pid=')));
    const owner = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
    check(typeof owner.pid === 'number', 'lock file names its owner', JSON.stringify(owner));

    mark = logText().length;
    const t0 = Date.now();
    const second = launch();
    const secondCode = await second.exited;
    check(secondCode === 0 && Date.now() - t0 < 15000, 'second launch exits 0 at once', `exit ${secondCode} after ${Date.now() - t0} ms`);
    const lockAfterSecond = fs.existsSync(lockFile) ? JSON.parse(fs.readFileSync(lockFile, 'utf8')).pid : undefined; // the first app is still closing
    const afterSecond = ownerLines(mark).filter((l) => l.includes('opened pid='));
    check(afterSecond.length === 0, 'second launch never opened the database', 'no "opened" line after it started');
    check(logText().includes('another Dozu instance is already running'), 'second launch logged why it left');
    check(lockAfterSecond === owner.pid, 'lock still belonged to the first owner after the second launch', `pid ${lockAfterSecond}`);

    const firstCode = await first.exited; // the hold scenario saw the second launch and quits the app normally
    mark = 0;
    const l1 = ownerLines(0);
    check(firstCode === 0, 'first app quit normally', `exit ${firstCode}`);
    check(l1.some((l) => l.includes('database closed')), 'quitting closed the database through the shutdown request', l1.filter((l) => /shutdown|closed/.test(l)).join(' | '));
    check(backups().some((f) => f.endsWith('-exit.tar.gz')), 'a backup was taken on clean exit', backups().join(', '));
    check(!fs.existsSync(lockFile), 'lock file was released');
    const topicsAfterQuit = topicsIn(l1);

    // 3
    mark = logText().length;
    const third = launch({ DOZU_SMOKE_SCENARIO: 'hold' });
    await until(() => ownerLines(mark).some((l) => l.includes('opened pid=')));
    const thirdPid = JSON.parse(fs.readFileSync(lockFile, 'utf8')).pid;
    killTree(third.child.pid); // everything dies at once, nothing gets to run cleanup
    await third.exited;
    await sleep(500);
    check(fs.existsSync(lockFile), 'hard kill left the lock file behind', `owner pid ${thirdPid}`);
    mark = logText().length;
    const fourth = launch();
    await until(() => ownerLines(mark).some((l) => l.includes('opened pid=')));
    const l4 = ownerLines(mark);
    check(l4.some((l) => l.includes('recoveredStaleLock=true')), 'relaunch took over the stale lock', l4.find((l) => l.includes('opened pid=')));
    check(topicsIn(l4) === (topicsAfterQuit ?? 0) + 2, 'no committed row lost across the kill', `topics ${topicsAfterQuit} -> +1 (killed launch) +1 (this launch) = ${topicsIn(l4)}`);
    killTree(fourth.child.pid);
    await fourth.exited;

    // 4
    fs.writeFileSync(path.join(dataDir, 'database', 'global', 'pg_control'), Buffer.alloc(8192, 7));
    mark = logText().length;
    const fifth = launch();
    await until(() => ownerLines(mark).some((l) => l.includes('opened pid=')), 120000);
    const l5 = ownerLines(mark);
    check(topicsIn(l5) === (topicsAfterQuit ?? 0) + 1 && l5.some((l) => /restoredFrom=.+\.tar\.gz/.test(l)), 'damaged database restored from the exit backup (its rows + this launch)', l5.find((l) => l.includes('opened pid=')));
    check(fs.readdirSync(dataDir).some((f) => f.startsWith('database.damaged-')), 'damaged folder kept aside');
    killTree(fifth.child.pid);
    await fifth.exited;

    console.log(failed ? `\n[owner-smoke] FAILED (${failed})` : '\n[owner-smoke] PASSED');
    if (!failed) fs.rmSync(tmp, { recursive: true, force: true });
    process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('[owner-smoke] harness error', e); process.exit(2); });
