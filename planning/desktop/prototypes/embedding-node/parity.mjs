// THROWAWAY: compare Node vectors with out/python-ref.json and print timings.
import { readFileSync, writeFileSync } from "node:fs";
import { verify, load } from "./embedder.mjs";
const ref = JSON.parse(readFileSync(new URL("./out/python-ref.json", import.meta.url), "utf8"));
const fx = JSON.parse(readFileSync(new URL("./fixture.json", import.meta.url), "utf8"));
const T = ref.texts, ND = fx.documents.length, NQ = fx.queries.length;
let t0 = performance.now(); verify(); const shaMs = performance.now() - t0;
t0 = performance.now(); const m = await load(); const loadMs = performance.now() - t0;
const rssAfterLoad = process.memoryUsage().rss;
const dot = (a, b) => { let s = 0; for (let i = 0; i < 384; i++) s += a[i] * b[i]; return s; };
const single = []; for (const t of T) single.push(await m.embedSingle(t));
const batch = await m.embedBatch(T);
const tokMismatch = T.map((t, i) => JSON.stringify(m.ids(t)) === JSON.stringify(ref.tokenIds[i]) ? null : i).filter((x) => x !== null);
const cos = (vs, rs) => vs.map((v, i) => dot(v, rs[i]));
const cs = cos(single, ref.single), cb = cos(batch, ref.batch);
const top1 = (V) => fx.queries.map((_, qi) => { let best = -1, bi = -1; for (let d = 0; d < ND; d++) { const s = dot(V[d], V[ND + qi]); if (s > best) { best = s; bi = d; } } return bi; });
const p1s = top1(ref.single), n1s = top1(single), p1b = top1(ref.batch), n1b = top1(batch);
const same = (a, b) => a.filter((x, i) => x === b[i]).length;
const relevant = (r) => r.filter((d, qi) => fx.documents[d].topic === fx.queries[qi].topic).length;
const maxAbs = (vs, rs) => Math.max(...vs.map((v, i) => Math.max(...Array.from(v, (x, d) => Math.abs(x - rs[i][d])))));
// timing
t0 = performance.now(); for (const t of T) await m.embedSingle(t); const msSingle = (performance.now() - t0) / T.length;
const b32 = [...T, ...T].slice(0, 32); await m.embedBatch(b32);
t0 = performance.now(); for (let k = 0; k < 5; k++) await m.embedBatch(b32); const msB32 = (performance.now() - t0) / 5 / 32;
const r = {
  ort: m.ortVersion, node: process.version, shaVerifyMs: Math.round(shaMs), loadMs: Math.round(loadMs),
  rssAfterLoadMB: +(rssAfterLoad / 2 ** 20).toFixed(1), rssPeakMB: +(process.resourceUsage().maxRSS / 1024).toFixed(1),
  tokenIdMismatches: tokMismatch,
  single: { minCos: Math.min(...cs), meanCos: cs.reduce((a, b) => a + b) / cs.length, maxAbsDelta: maxAbs(single, ref.single), pass: cs.every((c) => c >= 0.9999) },
  batch: { minCos: Math.min(...cb), meanCos: cb.reduce((a, b) => a + b) / cb.length, maxAbsDelta: maxAbs(batch, ref.batch), pass: cb.every((c) => c >= 0.9999) },
  top1: { singleSame: `${same(p1s, n1s)}/${NQ}`, batchSame: `${same(p1b, n1b)}/${NQ}`, nodeRelevantSingle: relevant(n1s), pythonRelevantSingle: relevant(p1s) },
  nodeSingleVsNodeBatchMinCos: Math.min(...single.map((v, i) => dot(v, batch[i]))),
  python: { load: ref.loadSeconds, msSingle: ref.msPerTextSingle, msB32: ref.msPerTextBatch32, ort: ref.onnxruntime },
  node_ms: { single: +msSingle.toFixed(2), batch32: +msB32.toFixed(2) },
  worstSingle: cs.map((c, i) => [c, i]).sort((a, b) => a[0] - b[0]).slice(0, 3),
};
console.log(JSON.stringify(r, null, 1));
writeFileSync(new URL(`./out/parity-${r.ort}.json`, import.meta.url), JSON.stringify(r, null, 1));
