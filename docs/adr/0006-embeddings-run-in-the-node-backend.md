# Embeddings run in the Node backend; vectors use pgvector in PGlite

The Local Service computes embeddings itself with `onnxruntime-node`, using the same quantized `paraphrase-multilingual-MiniLM-L12-v2` model the Python service used, and the Python embedding service is not shipped. Vectors are stored in a pgvector column in PGlite (ADR 0008) and searched with exact distance, limited to one topic. A plain-array design was considered first, because pgvector has no official native Windows builds, but in PGlite copying vectors out to compare them in JavaScript took 1.7 s for a 10k-vector topic against 10.5 ms with pgvector, which PGlite ships as an npm extension. This removes a bundled Python runtime, a second port and a process handshake from every launch. The prototype in `planning/desktop/prototypes/embedding-node/` matched the Python service's vectors exactly.

## Consequences

- `onnxruntime-node` is pinned to an exact version: vectors from different ONNX Runtime versions differ enough to change search results. Changing it, or the model, means re-embedding; each vector records the model that made it.
- Text is normalized to NFC before embedding, and PDF pages are split into pieces of at most 128 tokens.
- Windows installs need the Visual C++ runtime.
