# Desktop embeddings and vector search: research

Date: 2026-12-06. Status: research only. Nothing here is an accepted decision, and no app code was changed.

Question: how should the Windows desktop app (single local user, open source, Redis removed, no size budget, **must launch reliably**, users bring their own AI providers) generate embeddings and store/search vectors?

Fixed inputs: Electron plus a local Node backend is the likely shell. The database may stay PostgreSQL (portable binaries) or move to PGlite or SQLite. That decision is being made separately.

---

## 1. Current state in the repo

### 1.1 Embedding service (`services/embedding`)

| Fact | Evidence |
|---|---|
| Model: **`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`**, pinned to revision `86741b4e3f5cb7765a600d3a3d55a0f6a6cb443d`, Apache-2.0 | `services/embedding/src/app/core/model_manager.py:10-11`, `services/embedding/packaging/model-manifest.json:2-4` |
| Contract: 384 dims, `max_seq_length` 128 tokens, L2-normalized, mean pooling | `model_manager.py:53-54`, `:92-99`, `model-manifest.json:6-8` |
| Two backends: `torch` (default, FP32 `model.safetensors`, 470,641,600 B) and `onnx-int8` (upstream `onnx/model_quint8_avx2.onnx`, 118,453,870 B, **from the same pinned revision**) | `core/config.py:10,23`, `model_manager.py:47-65`, `model-manifest.json` file entries |
| ONNX path already uses the HF `tokenizers` `tokenizer.json`, with truncation at 128, padding, masked mean pooling, then normalization | `model_manager.py:56-65`, `:84-94` |
| Inference runs serially under a lock, in chunks of 16, and checks each vector is finite and unit-norm | `model_manager.py:72-100` |
| HTTP API: `POST /single/text/embedding {query}` returns `{embedding}`. `POST /segments/embedding {segments[]}` returns the segments with `embedding` added. `POST /embedding/compare {query,pattern}` returns `{similarity,...}`. `POST /pdf/page/embedding {fileUrl}` returns `{embeddings:[{pageNumber,charCount,embedding}], pageCount}`. YouTube endpoints return `{count, embeddings}` | `api/endpoints/embedding.py:20-72`, `api/endpoints/pdf.py:15-24`, `services/pdf/pdf_service.py:30-41`, `api/endpoints/youtube.py:77-81` |
| Limits: at most 512 segments, each up to 20,000 characters | `schemas/embedding_schema.py:7-10`, `:16` |
| Desktop profile requires a bearer token of at least 32 characters, rejects requests that carry an `Origin` header, and binds to loopback | `core/config.py:27-28`, `src/app/main.py:30-33` |

**The "batch bug".** The archived ADR records a "known batch schema defect": `/segments/embedding` had a `Dict` response model while it returned a list (`git show 651667a^:planning/architecture-proof/adr-0001.md`). Commit `66db470` fixed it, so the route now declares `response_model=List[Dict]` (`embedding.py:36`), as the archived `planning/embedding-runtime/README.md` confirms. Issues that remain open:

1. **PDF pages are truncated at 128 tokens.** Each page's whole text is embedded as one input (`file_pdf_pipeline.py:265-266`), but the tokenizer and the model cut input at 128 tokens (`model_manager.py:54,57`). Only roughly the first 80–100 words of each page affect retrieval. This limits quality more than any runtime choice does.
2. **INT8 vectors depend on batch composition.** In the archived measurement, the same text embedded alone and in a mixed batch had cosine similarity 0.9965 (archived `planning/embedding-runtime/README.md`). Padding to the longest item in a batch changes the dynamic-quantization ranges.
3. **apps/api never sends the desktop bearer token** (`apps/api/src/services/embedding/v1/BaseEmbeddingStrategy.ts:58-63`, `services/embedding/v1/api/api.ts:36-45`), so the `desktop` profile would reject every call as wired today.

### 1.2 How apps/api calls the service and stores and searches vectors

- Base URL comes from `EMBEDDING_API_URL` (`apps/api/src/services/embedding/v1/api/api.ts:7`).
- Ingestion: `PdfFileEmbeddingStrategy` posts an R2 presigned URL to `/pdf/page/embedding` (`strategies/PdfFileEmbeddingStrategy.ts:22,48-55`). `YoutubeEmbeddingStrategy` posts to `/youtube/segments/embedding` (`strategies/YoutubeEmbeddingStrategy.ts:24,62`). Both map results to rows and call `insertEmbeddingsBatch` (`BaseEmbeddingStrategy.ts:105-108`, `repositories/embedding/embedding.repo.ts:28-39`).
- Query: `queryTopSimilarity` embeds the query through `/single/text/embedding`, then calls `findSimilarEmbeddings({queryEmbedding, topicId, topK})` (`BaseEmbeddingStrategy.ts:54-71`).
- Feynman scoring calls `/embedding/compare` and thresholds the result: `isCorrect = similarity > 0.75`, `score = ceil(sim/0.25)` (`services/feynman/feynman.service.ts:41-50`). **These thresholds are tied to this specific model's similarity distribution.**
- Schema: `embeddings` table with `embedding vector(384) NOT NULL`, an HNSW index `vector_cosine_ops`, a `topic_id` FK with cascade, `origin_content jsonb`, `metadata jsonb`, `content_type`, and `chunk_index` (`apps/api/src/models/embedding/embedding.model.ts:19-61`).
- Search SQL: `1 - (embedding <=> $q::vector)` with `WHERE topic_id = $1 ORDER BY ... LIMIT topK` (default 5) (`embedding.repo.ts:100-122`). A global variant without a topic filter also exists (`:128-152`), but nothing in `src` calls it.
- `apps/api/src/utils/pgvector.ts` has `toVectorSql` and `cosineSimilarity` helpers.
- `apps/api/src/utils/embedding/embeddingGenerator.ts` is an older TF-IDF feature-hashing "embedding" in 384 dims that **depends on Redis** (`:2,35-36`). It is exported but nothing imports it, so it can be deleted along with Redis.
- No Drizzle migrations are committed under `apps/api/drizzle`. The pgvector dependency exists only through the `vector()` column type and the HNSW index.

### 1.3 What the archived proofs already established (before commit `651667a`)

- PyTorch FP32 component: **1,249 MB installed**, 21,688 files, backend ready in 11.0 s, 746 MB working set. ONNX quint8 component: **291 MB installed**, 4,188 files, ready in **2.27 s**, 498 MB working set (Windows 11, i5-13400F). Both used embedded Python 3.13 (`git show 651667a^:planning/embedding-runtime/measurements.json`).
- Quality on a 16-document bilingual fixture: ONNX and Torch had the same top-1 result for 16/16 queries, 15/16 top-1 results were relevant for both, and the same held for cross-language en↔vi. Mean vector cosine between the two was 0.9949 (minimum 0.9846) (`651667a^:planning/embedding-runtime/quality-comparison.json`). This is a smoke test, not a representative evaluation.
- Both Python bundles load the host's `MSVCP140.dll` (ONNX also loads `MSVCP140_1.dll`) from System32 without shipping it. That is a real launch-reliability gap on clean machines.
- PostgreSQL 17.11 (EDB binaries) was proven **without pgvector**. The candidate schema needed "finite array storage" for vectors (`651667a^:planning/architecture-proof/adr-0001.md:9`). pgvector was deferred.

---

## 2. Embedding generation options

Reference model facts:
- The current model covers 50+ languages **including `vi`**, with 384 dims and 128-token max ([SBERT pretrained models](https://raw.githubusercontent.com/UKPLab/sentence-transformers/master/docs/sentence_transformer/pretrained_models.md), [model card](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2)).
- The upstream repo ships ONNX variants alongside the weights. The HF tree API lists `onnx/model.onnx` at 470 MB, `model_O1..O3` at about 470 MB, an FP16 file at 235 MB, and quantized files around 118 MB ([HF tree API](https://huggingface.co/api/models/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2/tree/main/onnx)).
- The Xenova transformers.js port provides `model_quantized.onnx` / `model_int8.onnx` at 118 MB, `model_fp16.onnx` at 235 MB and `model_q4.onnx` at 399 MB ([Xenova repo](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/tree/main/onnx)). Q4 is *larger* than int8 here because about 96M of the parameters are the 250k × 384 token-embedding table, which q4 leaves unquantized. q4 is therefore not a useful size lever for this model.

### 2.1 Options compared

| | A. Keep Python FastAPI sidecar (embedded Python + ONNX int8) | B. In-process Node: `onnxruntime-node` (+ transformers.js tokenizer/pipeline) | C. Ollama / LM Studio embedding endpoint | D. Provider APIs (OpenAI etc.) | E. Hybrid: B as default, C/D optional |
|---|---|---|---|---|---|
| Windows packaging | Already proven: embedded CPython 3.13 ZIP, hash-locked wheels, assembler script (archived README). Extra process, port, token and supervisor. Must ship or check the VC++ runtime | npm native addon. `onnxruntime-node` 1.31.1 ships prebuilt Windows x64/arm64 CPU binaries, plus DirectML ([ORT Node docs](https://onnxruntime.ai/docs/get-started/with-javascript/node.html), `npm view onnxruntime-node`). Needs `asarUnpack` for `.node`/`.dll`/`.onnx` ([Microsoft Electron guide](https://learn.microsoft.com/en-us/WINDOWS/APPS/dev-tools/winapp-cli/guides/electron-winml-addon), [Electron asar docs](https://electronjs.org/ja/docs/latest/tutorial/asar-archives)). Requires the VC++ 2019+ runtime ([ORT install](https://onnxruntime.ai/docs/install/)) | Nothing to ship, but depends on a separately installed app | Nothing to ship | Ships B. C and D are adapters |
| Launch reliability | Medium. A second runtime that can fail on its own (port conflicts, AV quarantine of `python.exe`, missing MSVCP140). Startup took 2.27 s for ONNX | **High**, if the model loads lazily or in a `utilityProcess`. One runtime and no port. Main risk is the VC++ runtime, which can be shipped app-local or through the NSIS redist | Not under our control. Ollama may not be running | Needs network and a key | Best: core features never depend on C or D |
| Model size on disk | About 291 MB for the whole component (118 MB model + Python + wheels) | 118 MB model + about 9 MB tokenizer + ORT Windows binaries (the npm tarball is 307 MB across all platforms, and electron-builder can prune the other platforms) | 0 for us. Users download for example bge-m3 at 1.2 GB ([Ollama bge-m3](https://ollama.com/library/bge-m3)) | 0 | About B |
| en/vi quality | Same model, proven by smoke test | **Same artifact** possible: load the pinned `onnx/model_quint8_avx2.onnx` with the same SHA-256. Pooling and normalization must be reimplemented in JS (about 10 lines, as in `model_manager.py:84-94`). transformers.js `feature-extraction` also offers `pooling:'mean', normalize:true` | Depends on the model the user picks. bge-m3 supports 100+ languages and 8K context, which is better for long PDF pages | text-embedding-3-small: 8192 tokens, MTEB 62.3% ([OpenAI guide](https://developers.openai.com/api/docs/guides/embeddings)) | Local is the baseline. Optional higher quality |
| CPU speed | Measured: ready in 2.27 s, serial, two threads | Same ORT kernels, so expect parity. **Not measured in Node** | GPU or CPU, user's machine | Network latency | |
| Offline | Yes | Yes. Must set `env.allowRemoteModels=false` / `local_files_only` so transformers.js never reaches the Hub ([transformers.js custom usage](https://huggingface.co/docs/transformers.js/custom_usage)) | Yes, if installed | No | Yes, by default |
| Vector compatibility on model switch | — | — | Different vector space and dims (bge-m3 has 1024, per [config](https://huggingface.co/BAAI/bge-m3/raw/main/config.json)) | Different space. `dimensions` can truncate to 384 but the space is still different ([OpenAI guide](https://developers.openai.com/api/docs/guides/embeddings)) | Needs a re-embedding strategy (2.3) |

Notes:
- **transformers.js in Node uses `onnxruntime-node`**, with devices `dml`, `webgpu` and `cpu` on win32, and CPU as the default ([backends/onnx.js](https://raw.githubusercontent.com/huggingface/transformers.js/main/packages/transformers/src/backends/onnx.js)). The current package depends on `onnxruntime-node` 1.31.1 and on `sharp` ([package.json](https://raw.githubusercontent.com/huggingface/transformers.js/main/packages/transformers/package.json); the npm "latest" tag is 4.3.2). `sharp` is another native dependency that serves no purpose for text. Using **`onnxruntime-node` directly plus a tokenizer** keeps the native surface to a single addon. Tokenizer choices are transformers.js `AutoTokenizer` from the local `tokenizer.json`, or the `@huggingface/tokenizers` JS package if it is acceptable.
- The `_avx2` suffix means the artifact was quantized targeting AVX2. ORT has portable kernels, but **numerics and speed on non-AVX2 CPUs are unverified**. Add this to the proof.
- Ollama: `POST /api/embed` with `input: string[]` returns L2-normalized `embeddings` ([Ollama embeddings](https://docs.ollama.com/capabilities/embeddings)). OpenAI-compatible `/v1/embeddings` accepts `model`, `input` and `dimensions` ([Ollama OpenAI compat](https://docs.ollama.com/api/openai-compatibility)). LM Studio exposes OpenAI-compatible embeddings at `http://localhost:1234/v1` ([LM Studio docs](https://lmstudio.ai/docs/developer/openai-compat/embeddings)). A single "OpenAI-compatible embeddings" adapter therefore covers OpenAI, Ollama and LM Studio. Anthropic/Claude and GitHub Copilot do not offer a general embeddings API to end users, so "bring your own provider" for embeddings in practice means OpenAI-compatible endpoints.
- If the local model is ever upgraded, `intfloat/multilingual-e5-small` is a same-dimension (384), 12-layer, MIT-licensed multilingual model with `vi`, **512-token** context, and required `query: ` / `passage: ` prefixes ([model card](https://huggingface.co/intfloat/multilingual-e5-small/raw/main/README.md), [config](https://huggingface.co/intfloat/multilingual-e5-small/raw/main/config.json)). It would fix most of the 128-token PDF truncation, but it is a **different vector space**: switching requires a full re-embed and re-tuning the Feynman 0.75 threshold. Treat it as a separate, later experiment.

### 2.2 Verdict on generation

**B (in-process `onnxruntime-node` with the already-pinned `model_quint8_avx2.onnx`) as the default, with C/D as optional adapters (E).** It reuses the exact artifact, checksum and pooling contract that the archived Python proof validated. It removes the second runtime, the loopback port, the bearer token and the Python supervisor, which were the main launch-failure surfaces. Run it in an Electron `utilityProcess` or a worker thread so that a model-load failure degrades search instead of blocking app startup.

Fallback: **A**, the Python sidecar with `DOZU_EMBEDDING_BACKEND=onnx-int8`. It is already assembled and contract-tested, at the cost of about 290 MB and a second process.

### 2.3 Model switching and re-embedding strategy (applies whatever the runtime)

Vectors from different models, or even different quantizations, must never be compared with each other. Proposal:

1. Add an `embedding_model` / `embedding_space` key per row, or per topic/source, for example `mMiniLM-L12-v2@86741b4:onnx-quint8-avx2:384`. Store `dims` as well.
2. Search filters by the active space. Rows in another space are "stale", not wrong.
3. On a switch, re-embed in the background from the stored `origin_content` / source text. PDF pages and transcript sentences are already stored in `origin_content jsonb`, so no re-download is needed. Show progress. Until it finishes, search uses the old space with the old model when that model is still available, or reports itself as partially indexed.
4. Torch FP32 and ONNX int8 vectors are about 0.995 cosine apart. That is close, but ties and top-K can shift. Treat the move from website (Torch) data to desktop (ONNX) as a re-embed, not an in-place reuse.
5. The Feynman threshold (`> 0.75`) must be tied to the space. With a provider model the threshold must be recalibrated, or Feynman scoring should always use the local model.

At personal scale, re-embedding is cheap: 100k chunks at about 100–300 texts/s on CPU takes minutes. That throughput is an estimate and must be measured in the proof.

---

## 3. Vector storage options

### 3.1 Data scale estimate (personal app)

Assume a heavy user with 300 PDFs × 40 pages = 12k page vectors, and 300 YouTube videos × 300 sentences = 90k. That is about **100k vectors × 384 × 4 B ≈ 150 MB** of float32, about 75 MB as halfvec. Every current query is **filtered by `topic_id`** (`embedding.repo.ts:116`), so a typical search scans hundreds to a few thousand rows. Exact brute force over 100k × 384 is about 38M multiply-adds, roughly 10–50 ms in JS or SQL. **No ANN index is needed at this scale.** HNSW mainly adds build cost and approximate results.

### 3.2 Options compared

| | pgvector on portable Postgres | PGlite + pgvector | SQLite + sqlite-vec | LanceDB (embedded) | Plain arrays + brute-force cosine in app |
|---|---|---|---|---|---|
| Windows support | **No official Windows binaries.** The README offers building with Visual Studio `nmake /F Makefile.win`, or conda-forge/Docker ([pgvector README](https://github.com/pgvector/pgvector), v0.8.7). EDB's pgvector docs cover Linux packages only ([EDB pgvector install](https://www.enterprisedb.com/docs/pg_extensions/pgvector/installing/)). Only unofficial community DLLs exist ([andreiramani builds](https://github.com/andreiramani/pgvector_pgsql_windows/releases)). We would have to build `vector.dll` ourselves in CI against the exact EDB PG major | WASM, so no native binaries. `@electric-sql/pglite` 0.6.1 + `@electric-sql/pglite-pgvector` 0.1.1 (npm, separate package) ([PGlite extensions](https://pglite.dev/extensions/)). Node filesystem persistence through `dataDir` ([PGlite filesystems](https://pglite.dev/docs/filesystems)) | `sqlite-vec` 0.1.9 publishes `sqlite-vec-windows-x64` (`npm view sqlite-vec`). Loads into `better-sqlite3` or `node:sqlite` ([sqlite-vec JS](https://alexgarcia.xyz/sqlite-vec/js.html)) | `@lancedb/lancedb` 0.42.1 ships `win32-x64-msvc` and `win32-arm64-msvc` and needs Node ≥ 22 (`npm view`) | Pure JS. Nothing to break |
| Maturity | pgvector itself is very mature. The Windows build/distribution path is ours to own | PGlite is young (0.x) and has a **single exclusive connection** ([PGlite docs](https://pglite.dev/docs/)). Durability on NodeFS is not documented on that page | **Pre-v1, "expect breaking changes"** ([repo](https://github.com/asg017/sqlite-vec)). Brute-force `vec0` is stable. ANN (DiskANN/IVF) exists only in `0.1.10-alpha.*` ([releases](https://github.com/asg017/sqlite-vec/releases)) | 0.x, frequent releases, Rust native addon, and a second store next to the relational DB | n/a |
| Exact query parity with current SQL | Identical (`<=>`, HNSW) | Identical SQL | Different SQL (`vec_distance_cosine`, `vec0` KNN with metadata/partition columns) | Different API | App code |
| Migration effort from current schema | Lowest if Postgres stays: keep the Drizzle `vector(384)` column and HNSW. Cost sits in packaging and CI | Low: same Drizzle pg dialect and same SQL. Cost is swapping the `pg` driver for PGlite (Drizzle supports PGlite) and living with one connection | High if the whole DB moves to SQLite (every pg-specific model: jsonb, serial, timestamptz). Low for the vectors alone (a `BLOB` column) | Medium: dual-write and keep consistency with the relational rows | **Low on Postgres without the extension:** change `vector(384)` to `real[]` (or `bytea`), drop the HNSW index, move the cosine into SQL (`unnest` dot product) or into Node. Fits the "finite array storage" already noted in the archived PostgreSQL-only proof |
| Fit at 100k vectors | Overkill but fine | Fine. WASM is slower than native, but a topic-filtered scan is small | Fine (brute force) | Fine | Fine: 150 MB of Float32Array, or load per topic on demand |

### 3.3 Verdict on storage

The answer depends on the separate database decision, but in every branch **don't adopt pgvector's native Windows build as a launch dependency**:

- **If the database stays portable PostgreSQL (EDB):** store `real[]` (`float4[]`) of length 384 and do exact cosine. The vectors are already normalized, so cosine reduces to a dot product. Either use SQL (`SELECT ..., (SELECT sum(a*b) FROM unnest(embedding, $1::real[]) AS t(a,b)) AS sim ... WHERE topic_id=$2 ORDER BY sim DESC LIMIT k`) or load the topic's vectors into a Node `Float32Array`. That keeps the already-proven EDB 17 binaries untouched and avoids a self-built `vector.dll` that must match every PG minor release. Add `CHECK (array_length(embedding,1)=384)`.
- **If the database moves to PGlite:** use `@electric-sql/pglite-pgvector`. The SQL stays identical to today's, no native code is involved, and HNSW is optional (exact search is fine at this scale).
- **If the database moves to SQLite:** use a `BLOB` (Float32 little-endian) plus `sqlite-vec` `vec_distance_cosine`, or plain app-side brute force. Pin `sqlite-vec` 0.1.9 stable and do not take the alpha ANN releases.
- **LanceDB:** not recommended. It adds a second datastore with no benefit at this scale.

Hide all of this behind one repository seam: `insertChunks(spaceKey, rows)` and `searchTopK(spaceKey, topicId, queryVec, k)`. That lets the brute-force implementation and a pgvector or sqlite-vec implementation swap without touching the strategies.

---

## 4. Recommendation

**Primary:** in-process **`onnxruntime-node` (CPU EP)** running the already-pinned **`paraphrase-multilingual-MiniLM-L12-v2` `onnx/model_quint8_avx2.onnx`** (same SHA-256 as `model-manifest.json`), using the existing `tokenizer.json`, 128-token truncation, masked mean pooling and L2 normalization. Run it in an Electron `utilityProcess` or worker with lazy load, so the app UI and database never wait on it. Store vectors as **plain float arrays with exact brute-force cosine**: `real[]` on portable Postgres, the pgvector type on PGlite (pure WASM), or a BLOB on SQLite. Every row carries a **space key**. Provider and Ollama/LM Studio embeddings sit behind one optional OpenAI-compatible adapter that re-embeds into its own space. Feynman scoring stays on the local model.

Also ship the VC++ 2015–2022 x64 runtime, app-local or as an installer prerequisite, because ORT requires it. Delete the Redis-backed TF-IDF `embeddingGenerator.ts`.

**Fallback:** the existing **Python FastAPI sidecar with `DOZU_EMBEDDING_BACKEND=onnx-int8`** (embedded CPython 3.13, about 291 MB, ready in 2.27 s, already contract-tested). The storage choice is the same. apps/api would need to forward the desktop bearer token, which it does not do today.

**Separate follow-up (quality, not runtime):** the 128-token PDF-page truncation. Chunk pages into windows of 128 tokens or fewer. Chunking keeps the same model and only produces more rows. Alternatively, evaluate `multilingual-e5-small` (512 tokens, 384 dims), which requires a re-embed and a threshold change.

### 4.1 Smallest experiment that proves it

A throwaway Node script (or minimal Electron `utilityProcess`), Windows x64, run from a **packaged** Electron build on a **clean Windows VM without the VC++ redistributable**:

1. Load `onnxruntime-node` 1.31.1 and the pinned `model_quint8_avx2.onnx` plus `tokenizer.json` from `app.asar.unpacked`. Verify SHA-256 against `services/embedding/packaging/model-manifest.json`. Make sure no network is used (no Hub).
2. Embed the archived 36-input fixture (`git show 651667a^:planning/embedding-runtime/retrieval-fixture.json`, 16 en/vi documents and queries plus edge cases) **one text per call**, and again in batches of 16.
3. Compare against the Python ONNX service on the same inputs. Pass criteria: per-vector cosine ≥ 0.9999 to Python ONNX (same artifact, so near-identical results are expected), the same top-1 for 16/16 queries, all vectors finite and unit-norm, and dims = 384.
4. Store the vectors as a `real[]` column in the EDB Postgres 17 (or a PGlite) and as a JS `Float32Array`. Run `topK=5` with a topic filter and check that the ranking matches the in-memory result.
5. Record: cold load time, per-text latency, RSS, packaged size, behavior **with the VC++ runtime absent** (it should fail with a clear error, then pass once the app-local DLLs or redist are added), and one run on a non-AVX2 CPU or with AVX2 masked if available.
6. Synthetic scale check: 100k random unit vectors and brute-force top-5 latency, both in SQL `unnest` and in JS.

If step 1 or 3 fails, or the clean-VM launch is not reliable, fall back to the Python sidecar. That fallback is already packaged and needs only the VC++ runtime fix and token forwarding in apps/api.

---

## Sources

Repo (primary):
- `services/embedding/src/app/core/{config.py,model_manager.py}`, `services/embedding/packaging/model-manifest.json`, `services/embedding/src/app/api/endpoints/*.py`, `services/embedding/src/app/services/pdf/{file_pdf_pipeline.py,pdf_service.py}`
- `apps/api/src/models/embedding/embedding.model.ts`, `apps/api/src/repositories/embedding/embedding.repo.ts`, `apps/api/src/services/embedding/v1/**`, `apps/api/src/services/feynman/feynman.service.ts`, `apps/api/src/utils/{pgvector.ts,embedding/embeddingGenerator.ts}`
- Archived: `git show 651667a^:planning/architecture-proof/adr-0001.md`, `651667a^:planning/embedding-runtime/{README.md,measurements.json,quality-comparison.json}`

External:
- pgvector README (v0.8.7, Windows build, dimension limits): https://github.com/pgvector/pgvector
- EDB pgvector install (Linux packages): https://www.enterprisedb.com/docs/pg_extensions/pgvector/installing/
- Unofficial pgvector Windows builds: https://github.com/andreiramani/pgvector_pgsql_windows/releases
- PGlite overview (single connection): https://pglite.dev/docs/
- PGlite extensions (pgvector package): https://pglite.dev/extensions/
- PGlite filesystems (NodeFS): https://pglite.dev/docs/filesystems
- sqlite-vec repo (pre-v1): https://github.com/asg017/sqlite-vec
- sqlite-vec releases (0.1.9 stable, 0.1.10 alpha ANN): https://github.com/asg017/sqlite-vec/releases
- sqlite-vec Node usage: https://alexgarcia.xyz/sqlite-vec/js.html
- ONNX Runtime Node platforms/EPs: https://onnxruntime.ai/docs/get-started/with-javascript/node.html
- ONNX Runtime install (VC++ runtime requirement): https://onnxruntime.ai/docs/install/
- Microsoft Electron + ORT packaging (asar unpack): https://learn.microsoft.com/en-us/WINDOWS/APPS/dev-tools/winapp-cli/guides/electron-winml-addon
- Electron asar archives: https://electronjs.org/ja/docs/latest/tutorial/asar-archives
- transformers.js docs: https://huggingface.co/docs/transformers.js/index
- transformers.js custom/offline usage: https://huggingface.co/docs/transformers.js/custom_usage
- transformers.js Node backend source: https://raw.githubusercontent.com/huggingface/transformers.js/main/packages/transformers/src/backends/onnx.js
- transformers.js package.json: https://raw.githubusercontent.com/huggingface/transformers.js/main/packages/transformers/package.json
- Model card: https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2
- Model ONNX files (HF API): https://huggingface.co/api/models/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2/tree/main/onnx
- Xenova ONNX port: https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/tree/main/onnx
- SBERT multilingual language list: https://raw.githubusercontent.com/UKPLab/sentence-transformers/master/docs/sentence_transformer/pretrained_models.md
- multilingual-e5-small card/config: https://huggingface.co/intfloat/multilingual-e5-small/raw/main/README.md , https://huggingface.co/intfloat/multilingual-e5-small/raw/main/config.json
- Ollama embeddings: https://docs.ollama.com/capabilities/embeddings
- Ollama OpenAI compatibility: https://docs.ollama.com/api/openai-compatibility
- Ollama bge-m3: https://ollama.com/library/bge-m3 ; bge-m3 config: https://huggingface.co/BAAI/bge-m3/raw/main/config.json
- LM Studio embeddings: https://lmstudio.ai/docs/developer/openai-compat/embeddings
- OpenAI embeddings guide: https://developers.openai.com/api/docs/guides/embeddings
- npm registry metadata (`npm view`, 2026-12-06): onnxruntime-node 1.31.1, sqlite-vec 0.1.9 (+ windows-x64), @lancedb/lancedb 0.42.1, @electric-sql/pglite 0.6.1, @electric-sql/pglite-pgvector 0.1.1, @huggingface/transformers 4.3.2
