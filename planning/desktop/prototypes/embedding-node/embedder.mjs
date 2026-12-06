// THROWAWAY: Node port of services/embedding ModelManager (onnx-int8 path).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Tokenizer } from "@huggingface/tokenizers";
const require = createRequire(import.meta.url);
const ort = require(process.env.ORT_PKG || "onnxruntime-node");
const MANIFEST = new URL("../../../../services/embedding/packaging/model-manifest.json", import.meta.url);
const MODEL_DIR = new URL("./models/", import.meta.url);
const MAX = 128, PAD_ID = 0, CLS = 0, SEP = 2; // service pads with id 0 ("[PAD]" not in vocab -> pad_id=0)

export function verify() {
  const m = JSON.parse(readFileSync(MANIFEST, "utf8"));
  for (const p of ["onnx/model_quint8_avx2.onnx", "tokenizer.json"]) {
    const e = m.files.find((f) => f.path === p);
    const buf = readFileSync(new URL(p, MODEL_DIR));
    const sha = createHash("sha256").update(buf).digest("hex");
    if (sha !== e.sha256 || buf.length !== e.bytes) throw new Error(`checksum mismatch ${p}`);
  }
  return true;
}

export async function load({ threads = 2 } = {}) {
  const tj = JSON.parse(readFileSync(new URL("tokenizer.json", MODEL_DIR), "utf8"));
  const tc = JSON.parse(readFileSync(new URL("tokenizer_config.json", MODEL_DIR), "utf8"));
  const tok = new Tokenizer(tj, tc);
  const session = await ort.InferenceSession.create(new URL("onnx/model_quint8_avx2.onnx", MODEL_DIR).pathname.replace(/^\/([A-Za-z]:)/, "$1"), {
    executionProviders: ["cpu"], intraOpNumThreads: threads, interOpNumThreads: 1, graphOptimizationLevel: "all",
  });
  const ids = (t) => {
    const body = tok.encode(t, { add_special_tokens: false }).ids.slice(0, MAX - 2);
    return [CLS, ...body, SEP];
  };
  async function runChunk(texts) {
    const enc = texts.map(ids), L = Math.max(...enc.map((e) => e.length)), B = enc.length;
    const inp = new BigInt64Array(B * L).fill(BigInt(PAD_ID)), mask = new BigInt64Array(B * L), tt = new BigInt64Array(B * L);
    enc.forEach((e, b) => e.forEach((v, j) => { inp[b * L + j] = BigInt(v); mask[b * L + j] = 1n; }));
    const feeds = {
      input_ids: new ort.Tensor("int64", inp, [B, L]),
      attention_mask: new ort.Tensor("int64", mask, [B, L]),
      token_type_ids: new ort.Tensor("int64", tt, [B, L]),
    };
    const h = (await session.run(feeds)).last_hidden_state.data; // [B,L,384] float32
    const out = [];
    for (let b = 0; b < B; b++) {
      // float32 accumulation in the same order numpy uses is not guaranteed; use float64 then cast
      const v = new Float64Array(384); const n = enc[b].length;
      for (let j = 0; j < n; j++) { const o = (b * L + j) * 384; for (let d = 0; d < 384; d++) v[d] += h[o + d]; }
      let norm = 0; for (let d = 0; d < 384; d++) { v[d] /= Math.max(n, 1e-9); norm += v[d] * v[d]; }
      norm = Math.max(Math.sqrt(norm), 1e-12);
      const f = new Float32Array(384); for (let d = 0; d < 384; d++) f[d] = v[d] / norm;
      out.push(f);
    }
    return out;
  }
  async function embedBatch(texts) { // same 16-chunking as Python embed_batch
    const res = [];
    for (let i = 0; i < texts.length; i += 16) res.push(...(await runChunk(texts.slice(i, i + 16))));
    return res;
  }
  await embedBatch(["Readiness verifies real CPU inference."]);
  return { embedBatch, embedSingle: async (t) => (await embedBatch([t]))[0], ids, ortVersion: ort.env.versions?.common ?? require((process.env.ORT_PKG || "onnxruntime-node") + "/package.json").version };
}
