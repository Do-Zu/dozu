// THROWAWAY: brute-force top-5 over N random 384-d unit vectors in one Float32Array.
const N = +(process.argv[2] || 100000), D = 384, K = 5;
let seed = 42; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 - 0.5; };
const unit = (a, o) => { let s = 0; for (let d = 0; d < D; d++) { const x = rnd(); a[o + d] = x; s += x * x; } s = 1 / Math.sqrt(s); for (let d = 0; d < D; d++) a[o + d] *= s; };
const rss0 = process.memoryUsage().rss;
const M = new Float32Array(N * D); for (let i = 0; i < N; i++) unit(M, i * D);
const q = new Float32Array(D); unit(q, 0);
function topK(M, n, q) {
  const bs = new Float32Array(K).fill(-Infinity), bi = new Int32Array(K).fill(-1);
  for (let i = 0, o = 0; i < n; i++, o += D) {
    let s = 0; for (let d = 0; d < D; d++) s += M[o + d] * q[d];
    if (s > bs[K - 1]) { let j = K - 1; while (j > 0 && bs[j - 1] < s) { bs[j] = bs[j - 1]; bi[j] = bi[j - 1]; j--; } bs[j] = s; bi[j] = i; }
  }
  return [bi, bs];
}
for (let w = 0; w < 3; w++) topK(M, N, q);
const times = []; for (let r = 0; r < 20; r++) { const t = performance.now(); topK(M, N, q); times.push(performance.now() - t); }
times.sort((a, b) => a - b);
const t2 = []; for (let r = 0; r < 50; r++) { const t = performance.now(); topK(M, 2000, q); t2.push(performance.now() - t); } t2.sort((a, b) => a - b);
console.log(JSON.stringify({ N, bytesMB: (M.byteLength / 2 ** 20).toFixed(1), rssDeltaMB: ((process.memoryUsage().rss - rss0) / 2 ** 20).toFixed(1),
  top5_ms: { min: times[0].toFixed(1), median: times[10].toFixed(1), p95: times[19].toFixed(1) }, topicScan2000_medianMs: t2[25].toFixed(3), node: process.version }));
