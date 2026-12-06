# Prototype: embeddings in Node instead of the Python service

**Question:** Can the Node backend produce the same embeddings as `services/embedding`, so the Python service can be dropped?

**Verdict: go, with conditions.** Pin `onnxruntime-node` to the exact ONNX Runtime version the vectors were made with, normalize text to NFC, and split PDF pages into pieces of at most 128 tokens.

Run on the developer machine (Windows 11 x64, Visual C++ runtime already installed), not a clean VM.

## Setup

- Model: `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, its own int8 ONNX file; model and tokenizer SHA256 match the service manifest.
- Node: `onnxruntime-node` plus a JS tokenizer, mean pooling, L2-normalize, max 128 tokens (`embedder.mjs`).
- Python reference: the service's real `ModelManager` (`python_ref.py`).
- Inputs: 36 texts: the archived 16 en/vi documents and 16 queries (`fixture.json`), plus 4 edge inputs (`edge-inputs.json`).

## Parity (`parity.mjs`, results in `out/`)

| Node ORT | Python ORT | Min cosine (single) | Min cosine (batch) | Token ids | Top-1 | Result |
|---|---|---|---|---|---|---|
| 1.23.2 | 1.23.2 | 0.99999992 | 0.99999996 | 36/36 | 16/16 | Pass |
| 1.31.1 | 1.23.2 | 0.9925–0.9944 | – | – | 13/16 | Fail |
| 1.31.1 | 1.32.0 | exact match | – | – | – | Pass |

The numbers depend on the ONNX Runtime version, not on Node vs Python. 1.31.1 has no Intel Mac binary; 1.23.2 does.

Other observations:
- The same text embedded alone vs inside a batch reaches only 0.991 cosine, in both runtimes. Don't mix the two for vectors that are compared with each other.
- On decomposed (NFD) Vietnamese, Python's tokenizer drops accents (nhớ → nhơ); the JS tokenizer doesn't. Normalizing input to NFC removes the difference.

## Performance (`bench.mjs`, ORT 1.23.2)

| | Node | Python |
|---|---|---|
| Model load | 0.90 s | 0.87 s |
| Per text, single | 4.5 ms | 4.4 ms |
| Per text, batch of 32 | 2.45 ms | 2.36 ms |
| Memory after load | 374 MB RSS | – |
| Payload, Windows x64 | ~186 MB | 291 MB |

Brute-force top-5 over 100k normalized 384-d `Float32Array` vectors: median 43 ms.

## PDF text (`pdf.mjs`)

`unpdf` 2.2.3 extracted a generated 3-page en/vi PDF exactly, diacritics intact, in 92 ms. At the 128-token limit only about a third of each page reaches the vector today, so chunk pages into pieces of at most 128 tokens.

## Not proven

- Packaging inside Electron.
- A clean Windows machine without the Visual C++ runtime (onnxruntime needs it on Windows).
- CPUs without AVX2, and ARM.
- Real-world Vietnamese PDFs.
