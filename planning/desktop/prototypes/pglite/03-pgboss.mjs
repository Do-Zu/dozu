// PROTOTYPE, wipe me. pg-boss on PGlite. mode inproc (fromPglite adapter) | socket (plain pg connection string)
import { PGlite } from '@electric-sql/pglite';
import { PgBoss, fromPglite } from 'pg-boss';
import fs from 'node:fs'; import path from 'node:path';
const mode = process.argv[2] || 'inproc';
const t0 = performance.now();
let boss, pglite;
if (mode === 'inproc') {
  const dir = path.resolve('data/dữ liệu/Học viên/boss-inproc'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.dirname(dir), { recursive: true });
  pglite = await PGlite.create({ dataDir: dir });
  boss = new PgBoss({ db: fromPglite(pglite), backend: 'pglite' });
} else {
  boss = new PgBoss({ connectionString: process.argv[3], max: 4 });
}
const errors = []; boss.on('error', e => errors.push(e.message));
await boss.start();
const startMs = Math.round(performance.now() - t0);
const q = 'generate';
await boss.createQueue(q, { retryLimit: 2, retryDelay: 1, retryBackoff: false });
const seen = {}; let failsLeft = 1;
const done = new Promise(res => {
  boss.work(q, { pollingIntervalSeconds: 0.5, batchSize: 1 }, async ([job]) => {
    seen[job.data.n] = (seen[job.data.n] || 0) + 1;
    if (job.data.n === 3 && failsLeft-- > 0) throw new Error('transient LLM 429');
    if (Object.keys(seen).length === 5 && seen[3] >= 2) setTimeout(res, 300);
    return { ok: job.data.n };
  });
});
const t1 = performance.now();
const ids = []; for (let n = 1; n <= 5; n++) ids.push(await boss.send(q, { n }));
const dupe1 = await boss.send(q, { n: 99 }, { singletonKey: 'topic-42' });
const dupe2 = await boss.send(q, { n: 99 }, { singletonKey: 'topic-42' });
await Promise.race([done, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout 30s')), 30000))]).catch(e => errors.push(e.message));
const drainMs = Math.round(performance.now() - t1);
const j3 = await boss.getJobById(q, ids[2]);
console.log(JSON.stringify({ mode, startMs, drainMs, seen, job3: { state: j3?.state, retryCount: j3?.retryCount, output: j3?.output }, singleton: { first: !!dupe1, secondDeduped: dupe2 === null }, errors: errors.slice(0, 5) }));
await boss.stop({ graceful: true, timeout: 5000 });
if (pglite) await pglite.close();
process.exit(0);
