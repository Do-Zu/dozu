# Embeddings in the Local Service

Text vectors are computed here, with `onnxruntime-node`, instead of by the Python service in `services/embedding`
([ADR 0006](../../../../docs/adr/0006-embeddings-run-in-the-node-backend.md), [ADR 0007](../../../../docs/adr/0007-python-is-a-development-tool.md)).
The Desktop App ships no Python. Nothing in the Local Service calls `services/embedding` any more, and `EMBEDDING_API_URL` is gone.

```
model.ts             the model contract: id, revision, files with SHA256, 384 dims, 128 tokens, ORT 1.23.2, model key
encoding.ts          tokenization (NFC first), padding, mean pooling, L2 normalization: the Python service's rules
chunking.ts          cuts a text into passages of at most 128 tokens
engine.ts            verifies the files, loads tokenizer + ONNX session, embeds in chunks of 16
embedder.worker.ts   the worker thread that runs engine.ts
localEmbedder.ts     main-thread client: lazy start, request/response, clear errors, retry, restart after a crash
index.ts             localEmbedder (the service's one instance), textSimilarity
```

## How it behaves

- **Same vectors as the Python service.** Same int8 file (`onnx/model_quint8_avx2.onnx`), same tokenizer, same
  padding (id 0), same pooling, same 16-text chunks. `onnxruntime-node` is pinned to exactly `1.23.2`, the version the
  Python vectors were made with; other versions move vectors enough to change search results. `__tests__/parity.test.ts`
  compares token ids and vectors with fixed Python reference vectors (`__tests__/fixtures/python-reference.json`).
- **NFC.** Every text is normalized to NFC before tokenizing. Decomposed (NFD) Vietnamese gives the same vector as
  composed Vietnamese. (Python's tokenizer dropped accents on NFD input; the JS tokenizer does not.)
- **Off the main thread, loaded on first use.** Nothing is loaded at start-up. The first `embed()` starts a worker
  thread, which checks every model file's size and SHA256, loads the tokenizer and the ONNX session, and runs one test
  inference. Requests then run one at a time in that worker. `GET /api/v1/embedding/status` reports
  `idle | loading | ready` and the last load error.
- **Failures.** A missing or altered file, or a runtime that cannot load, rejects the call with `EmbeddingUnavailable`
  (HTTP 503) and a message that says what to do. Nothing is cached: the next call tries again. If the worker dies,
  pending calls fail and the next call starts a new worker.
- **Same text alone or in a batch differs slightly** (cosine ≈ 0.991, in Python too). Queries are embedded alone and
  documents in batches, as before.

## Where the model files are

Three files, ~127 MB, never committed (`apps/api/models/` is gitignored):

| | Folder |
|---|---|
| Development, Website build, tests | `apps/api/models/paraphrase-multilingual-MiniLM-L12-v2/` |
| Packaged Desktop App (#86) | `<resources>/models/paraphrase-multilingual-MiniLM-L12-v2/` next to the app, passed by Electron main as `DOZU_EMBEDDING_MODEL_DIR` |
| Website Docker image | fetched into `apps/api/models/` during `docker build` |
| Anywhere | `DOZU_EMBEDDING_MODEL_DIR=<absolute folder>` overrides |

The files are part of the app, not the Learner's data, so they are not under `DOZU_DATA_DIR`.

```powershell
pnpm --filter api-services model:fetch                       # download from Hugging Face at the pinned revision
pnpm --filter api-services model:fetch -- --from <folder>    # copy from a folder that already has them
```

Both verify SHA256 and skip files that are already correct. `DOZU_EMBEDDING_THREADS` (1–8, default 2) sets ONNX
Runtime's intra-op threads.

Tests that need the files are skipped with a warning when they are missing; set `DOZU_REQUIRE_EMBEDDING_MODEL=1` to
make that a failure (e.g. in CI once the files are cached there).

## Seams for later issues

- **#83 pgvector storage and search (done):** every vector is stored with the embedder's `modelKey`
  (`paraphrase-multilingual-MiniLM-L12-v2@86741b4e/onnx-int8/ort-1.23.2/chunk-128`) and the text it embedded; see
  [src/desktop/db/README.md](../desktop/db/README.md#vectors). Changing the model, its file or `onnxruntime-node` changes
  the key, and the Local Service re-embeds the older vectors in the background.
- **#84 128-token passages (done):** `embed()` cuts each text at 128 tokens, so sources are split with `chunk()` first,
  in the worker, where the tokenizer is. See [docs/embedding-flow.md](../../../../docs/embedding-flow.md) and
  `src/desktop/db/__tests__/retrieval.test.ts` (the en/vi retrieval check).
- **#85 Provider embeddings:** another `TextEmbedder` (`modelKey`, `chunk(texts)`, `embed(texts)`, `embedOne(text)`);
  `BaseEmbeddingStrategy` takes the embedder as a constructor argument. Its vectors are stored under its own key and
  searched only against queries it embedded. Its dimensions must be 384, or it needs a column of its own.
- **#86 clean Windows:** ship the three files under `resources/models/…` and `onnxruntime-node`'s `win32/x64` binaries
  (onnxruntime needs the Visual C++ runtime). The smoke (`pnpm --filter dozu-desktop smoke`) embeds inside the real
  utilityProcess.
