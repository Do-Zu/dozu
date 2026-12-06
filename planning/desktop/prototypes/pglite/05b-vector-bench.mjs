// PROTOTYPE, wipe me. Re-bench loads on the 110k-vector dir made by 05-vectors.mjs (incl. one-row-per-topic aggregate).
import { PGlite } from '@electric-sql/pglite';
import path from 'node:path';
const D = 384;
const dir = path.resolve('data/dữ liệu/Học viên/vectors');
let t = performance.now(); const db = await PGlite.create({ dataDir: dir }); const openMs = Math.round(performance.now() - t);
const q = new Float32Array(D).map(() => Math.random() - 0.5);
const top5 = vecs => { const best = []; for (const [id, v] of vecs) { let s = 0; for (let i = 0; i < D; i++) s += q[i] * v[i]; if (best.length < 5 || s > best[4][1]) { best.push([id, s]); best.sort((a, b) => b[1] - a[1]); if (best.length > 5) best.pop(); } } return best; };
const fromBin = b => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + D * 4));
async function bench(label, loader) {
  const runs = []; let n;
  for (let r = 0; r < 5; r++) { const t0 = performance.now(); const vecs = await loader(); const t1 = performance.now(); top5(vecs); const t2 = performance.now(); n = vecs.length; runs.push([t1 - t0, t2 - t1]); }
  runs.sort((a, b) => a[0] + a[1] - b[0] - b[1]); const [l, s] = runs[2];
  return { label, n, loadMs: +l.toFixed(1), scoreMs: +s.toFixed(1), totalMs: +(l + s).toFixed(1) };
}
const rowsArr = async (topic) => (await db.query(`select id, emb from v_arr ${topic == null ? '' : 'where topic_id=$1'}`, topic == null ? [] : [topic])).rows.map(r => [r.id, r.emb]);
const rowsBin = async (topic) => (await db.query(`select id, emb from v_bin ${topic == null ? '' : 'where topic_id=$1'}`, topic == null ? [] : [topic])).rows.map(r => [r.id, fromBin(r.emb)]);
const aggBin = async (topic) => {
  const r = (await db.query(`select array_agg(id order by id) ids, string_agg(emb, ''::bytea order by id) blob from v_bin ${topic == null ? '' : 'where topic_id=$1'}`, topic == null ? [] : [topic])).rows[0];
  const f = new Float32Array(r.blob.buffer.slice(r.blob.byteOffset, r.blob.byteOffset + r.blob.byteLength));
  return r.ids.map((id, i) => [id, f.subarray(i * D, (i + 1) * D)]);
};
const out = [];
for (const [name, topic] of [['topic 500', 7], ['topic 10k', 9999], ['all 110k', null]]) {
  out.push(await bench(`real[] rows, ${name}`, () => rowsArr(topic)));
  out.push(await bench(`bytea rows, ${name}`, () => rowsBin(topic)));
  out.push(await bench(`bytea aggregated 1 row, ${name}`, () => aggBin(topic)));
}
console.log('open', openMs, 'ms'); for (const r of out) console.log(JSON.stringify(r));
console.log('rssMB', Math.round(process.memoryUsage().rss / 1e6));
await db.close();
