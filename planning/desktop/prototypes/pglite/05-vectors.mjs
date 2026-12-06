// PROTOTYPE, wipe me. 100k x 384-d vectors as real[] vs bytea in PGlite; load one topic, brute-force cosine top-5 in JS.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs'; import path from 'node:path';
const D = 384, N = 100_000, TOPICS = 200; // 500 vectors per topic, plus one big topic below
const BIG = 10_000; // extra rows in topic 9999 to show a heavy topic
const dir = path.resolve('data/dữ liệu/Học viên/vectors'); fs.rmSync(dir, { recursive: true, force: true });
const rnd = () => { const v = new Float32Array(D); let s = 0; for (let i = 0; i < D; i++) { v[i] = Math.random() - 0.5; s += v[i] * v[i]; } s = Math.sqrt(s); for (let i = 0; i < D; i++) v[i] /= s; return v; };
const mb = () => Math.round(process.memoryUsage().rss / 1e6);
const dirSize = d => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).reduce((a, e) => a + fs.statSync(path.join(e.parentPath ?? e.path, e.name)).size, 0);
const db = await PGlite.create({ dataDir: dir });
const sizeEmpty = dirSize(dir);
await db.exec(`create table v_arr (id serial primary key, topic_id int not null, emb real[] not null);
create table v_bin (id serial primary key, topic_id int not null, emb bytea not null);
create index on v_arr(topic_id); create index on v_bin(topic_id);`);
const out = { rssStartMB: mb() };
const total = N + BIG;
let t = performance.now();
for (let start = 0; start < total; start += 1000) {
  const ids = [], arrs = [], bins = [];
  for (let i = start; i < Math.min(total, start + 1000); i++) { const v = rnd(); ids.push(i < N ? i % TOPICS : 9999); arrs.push('{' + Array.from(v).join(',') + '}'); bins.push(Buffer.from(v.buffer)); }
  await db.query(`insert into v_arr (topic_id, emb) select * from unnest($1::int[], $2::text[]::real[][])`.replace('$2::text[]::real[][]', '$2::text[]'), [ids, arrs]).catch(async () => {
    for (let k = 0; k < ids.length; k++) await db.query('insert into v_arr (topic_id, emb) values ($1, $2::real[])', [ids[k], arrs[k]]);
  });
  await db.transaction(async tx => { for (let k = 0; k < ids.length; k++) await tx.query('insert into v_bin (topic_id, emb) values ($1, $2)', [ids[k], bins[k]]); });
}
out.insertBothMs = Math.round(performance.now() - t);
out.rows = (await db.query('select (select count(*) from v_arr)::int a, (select count(*) from v_bin)::int b')).rows[0];
const q = rnd();
const top5 = (vecs) => { const best = []; for (const [id, v] of vecs) { let s = 0; for (let i = 0; i < D; i++) s += q[i] * v[i]; if (best.length < 5 || s > best[4][1]) { best.push([id, s]); best.sort((a, b) => b[1] - a[1]); if (best.length > 5) best.pop(); } } return best; };
async function bench(label, table, topic, decode) {
  const runs = [];
  let res;
  for (let r = 0; r < 5; r++) {
    const t0 = performance.now();
    const rows = (await db.query(`select id, emb from ${table} ${topic == null ? '' : 'where topic_id = $1'}`, topic == null ? [] : [topic])).rows;
    const t1 = performance.now();
    res = top5(rows.map(row => [row.id, decode(row.emb)]));
    const t2 = performance.now();
    runs.push({ load: t1 - t0, score: t2 - t1, n: rows.length });
  }
  const med = k => +runs.map(r => r[k]).sort((a, b) => a - b)[2].toFixed(1);
  return { label, n: runs[0].n, loadMs: med('load'), scoreMs: med('score'), totalMs: +(med('load') + med('score')).toFixed(1), top1: res[0][0] };
}
const fromBin = b => new Float32Array(b.buffer, b.byteOffset, D);
const table = [];
table.push(await bench('real[]  topic (500)', 'v_arr', 7, x => x));
table.push(await bench('bytea   topic (500)', 'v_bin', 7, fromBin));
table.push(await bench('real[]  big topic (10k)', 'v_arr', 9999, x => x));
table.push(await bench('bytea   big topic (10k)', 'v_bin', 9999, fromBin));
table.push(await bench('bytea   all 110k', 'v_bin', null, fromBin));
table.push(await bench('real[]  all 110k', 'v_arr', null, x => x));
console.table(table);
out.relSizesMB = (await db.query(`select relname, round(pg_total_relation_size(oid)/1e6,1)::float mb from pg_class where relname in ('v_arr','v_bin')`)).rows;
out.rssPeakMB = mb();
await db.close();
out.dataDirMB = +(dirSize(dir) / 1e6).toFixed(1); out.emptyDataDirMB = +(sizeEmpty / 1e6).toFixed(1);
// backup
const db2 = await PGlite.create({ dataDir: dir });
t = performance.now(); const blob = await db2.dumpDataDir('gzip'); const dumpMs = Math.round(performance.now() - t);
const buf = Buffer.from(await blob.arrayBuffer()); fs.writeFileSync('data/backup.tar.gz', buf);
await db2.close();
t = performance.now(); const db3 = await PGlite.create({ loadDataDir: new Blob([buf]) }); const restoreMs = Math.round(performance.now() - t);
const rc = (await db3.query('select count(*)::int c from v_bin')).rows[0].c; await db3.close();
out.backup = { dumpMs, gzMB: +(buf.length / 1e6).toFixed(1), restoreToMemoryMs: restoreMs, restoredRows: rc };
console.log(JSON.stringify({ table, ...out }, null, 1));
