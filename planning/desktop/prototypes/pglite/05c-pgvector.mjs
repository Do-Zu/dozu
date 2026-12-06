// PROTOTYPE, wipe me. Same 110k vectors, exact cosine top-5 computed inside PGlite with pgvector (no ANN index) vs JS.
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import path from 'node:path';
const dir = path.resolve('data/dữ liệu/Học viên/vectors');
const db = await PGlite.create({ dataDir: dir, extensions: { vector } });
await db.exec('create extension if not exists vector');
let t = performance.now();
await db.exec(`drop table if exists v_pg; create table v_pg as select id, topic_id, emb::vector(384) emb from v_arr; create index on v_pg(topic_id);`);
console.log('convert 110k real[] -> vector', Math.round(performance.now() - t), 'ms');
const q = '[' + Array.from({ length: 384 }, () => (Math.random() - 0.5).toFixed(5)).join(',') + ']';
const plainSql = (where) => `select id, (select sum(a*b)/(sqrt(sum(a*a))*sqrt(sum(b*b))) from unnest(emb, $1::real[]) x(a,b)) s from v_arr ${where} order by s desc limit 5`;
for (const [name, where, args] of [['topic 500', 'where topic_id=7', []], ['topic 10k', 'where topic_id=9999', []], ['all 110k', '', []]]) {
  const runs = [];
  for (let r = 0; r < 5; r++) { const t0 = performance.now(); await db.query(`select id, 1 - (emb <=> $1) s from v_pg ${where} order by emb <=> $1 limit 5`, [q]); runs.push(performance.now() - t0); }
  runs.sort((a, b) => a - b);
  const r2 = []; for (let r = 0; r < 3; r++) { const t0 = performance.now(); await db.query(plainSql(where), [q.replace('[', '{').replace(']', '}')]); r2.push(performance.now() - t0); }
  r2.sort((a, b) => a - b);
  console.log(JSON.stringify({ name, pgvectorExactMs: +runs[2].toFixed(1), plainSqlRealArrayMs: +r2[1].toFixed(1) }));
}
console.log('rssMB', Math.round(process.memoryUsage().rss / 1e6));
await db.exec('drop table v_pg'); await db.close();
