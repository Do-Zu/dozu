// PROTOTYPE, wipe me. Cold opens, hard-killed writer, two processes on one data dir.
import { PGlite } from '@electric-sql/pglite';
import { amcheck } from '@electric-sql/pglite/contrib/amcheck';
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path';
const [cmd, ...args] = process.argv.slice(2);
const ROOT = path.resolve('data/dữ liệu/Học viên');
const self = new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function child(a, onLine) {
  const p = spawn(process.execPath, [self, ...a], { stdio: ['ignore', 'pipe', 'pipe'] });
  let buf = '', err = '';
  p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); onLine?.(l); } });
  p.stderr.on('data', d => err += d);
  p.done = new Promise(r => p.on('exit', (code, sig) => r({ code, sig, err: err.slice(-600) })));
  return p;
}
async function integrity(dir) {
  const t = performance.now();
  const db = await PGlite.create({ dataDir: dir, extensions: { amcheck } });
  const openMs = Math.round(performance.now() - t);
  await db.exec('CREATE EXTENSION IF NOT EXISTS amcheck');
  const r = (await db.query(`select count(*)::int n, coalesce(max(n),0)::int maxn, count(*) filter (where checksum <> md5(payload))::int bad from w`)).rows[0];
  const gaps = (await db.query(`select count(*)::int g from (select n, lag(n) over (order by n) p from w) x where p is not null and n <> p + 1`)).rows[0].g;
  const idx = await db.query(`select c.relname, bt_index_check(c.oid, true) from pg_class c join pg_am a on a.oid=c.relam where a.amname='btree' and c.relnamespace='public'::regnamespace`);
  await db.close();
  return { openMs, ...r, gaps, btreeChecked: idx.rows.length };
}
if (cmd === 'cold-child') {
  const t0 = performance.now();
  const db = await PGlite.create({ dataDir: args[0] });
  const t1 = performance.now();
  await db.query('select count(*) from topics');
  const t2 = performance.now();
  await db.close();
  const t3 = performance.now();
  console.log(JSON.stringify({ open: Math.round(t1 - t0), query: +(t2 - t1).toFixed(1), close: Math.round(t3 - t2), rssMB: Math.round(process.memoryUsage().rss / 1e6) }));
} else if (cmd === 'cold') {
  const dir = path.join(ROOT, 'cold'); fs.rmSync(dir, { recursive: true, force: true }); await fs.promises.cp(path.join(ROOT, 'baseline-floats'), dir, { recursive: true });
  const rows = [];
  for (let i = 0; i < +(args[0] || 20); i++) {
    const t = performance.now(); let out;
    const p = child(['cold-child', dir], l => out = JSON.parse(l));
    const ex = await p.done;
    rows.push({ i, ...out, processTotal: Math.round(performance.now() - t), exit: ex.code, err: ex.code ? ex.err : undefined });
  }
  console.table(rows);
  const s = k => { const v = rows.map(r => r[k]).filter(x => x != null).sort((a, b) => a - b); return { min: v[0], p50: v[Math.floor(v.length / 2)], max: v.at(-1) }; };
  console.log(JSON.stringify({ n: rows.length, failures: rows.filter(r => r.exit !== 0).length, open: s('open'), query: s('query'), close: s('close'), processTotal: s('processTotal'), rssMB: s('rssMB') }));
} else if (cmd === 'writer') {
  const db = await PGlite.create({ dataDir: args[0] });
  await db.exec(`create table if not exists w (n int primary key, payload text not null, checksum text not null, at timestamptz default now()); create index if not exists w_at on w(at);`);
  let n = (await db.query('select coalesce(max(n),0)::int m from w')).rows[0].m;
  console.log('READY ' + n);
  for (;;) {
    n++;
    const payload = ('Học viên ' + n + ' ').repeat(50);
    await db.transaction(async tx => {
      await tx.query('insert into w (n, payload, checksum) values ($1, $2, md5($2))', [n, payload]);
      await tx.query('update w set at = now() where n = $1', [Math.max(1, n - 7)]);
    });
    console.log('C ' + n);
  }
} else if (cmd === 'kill') {
  const dir = path.join(ROOT, 'killed'); fs.rmSync(dir, { recursive: true, force: true });
  const rounds = [];
  for (let i = 0; i < +(args[0] || 10); i++) {
    let lastAck = 0, ready;
    const readyP = new Promise(r => ready = r);
    const p = child(['writer', dir], l => { if (l.startsWith('READY')) ready(); else if (l.startsWith('C ')) lastAck = +l.slice(2); });
    await readyP; await sleep(500 + Math.random() * 2500);
    p.kill('SIGKILL'); const ex = await p.done;
    let res; try { res = await integrity(dir); } catch (e) { res = { error: e.message }; }
    rounds.push({ round: i, killSig: ex.sig, lastAckedCommit: lastAck, ...res, lostAcked: res.maxn != null ? Math.max(0, lastAck - res.maxn) : 'n/a' });
  }
  console.table(rounds); console.log(JSON.stringify(rounds));
} else if (cmd === 'two') {
  const dir = path.join(ROOT, 'two'); fs.rmSync(dir, { recursive: true, force: true });
  const log = [];
  let ackA = 0, ackB = 0, rA, rB;
  const A = child(['writer', dir], l => { if (l.startsWith('READY')) rA(l); else ackA = +l.slice(2); });
  log.push({ A_ready: await new Promise(r => rA = r) });
  await sleep(1000);
  const B = child(['writer', dir], l => { if (l.startsWith('READY')) rB(l); else ackB = +l.slice(2); });
  const bRes = await Promise.race([new Promise(r => rB = r).then(l => 'B opened: ' + l), B.done.then(e => 'B exited ' + JSON.stringify(e)), sleep(15000).then(() => 'B no READY in 15s')]);
  log.push({ B: bRes });
  await sleep(3000);
  log.push({ ackA, ackB, AaliveAfter: A.exitCode === null, BaliveAfter: B.exitCode === null });
  A.kill('SIGKILL'); B.kill('SIGKILL'); const ea = await A.done, eb = await B.done;
  log.push({ Aexit: ea.sig ?? ea.code, Aerr: ea.err.slice(-300), Bexit: eb.sig ?? eb.code, Berr: eb.err.slice(-300) });
  try { log.push({ reopen: await integrity(dir) }); } catch (e) { log.push({ reopenError: e.message }); }
  console.log(JSON.stringify(log, null, 1));
}
