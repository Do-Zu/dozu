# How embedding processing works

The Desktop App computes embeddings itself, in the Local Service. No text leaves the machine and no Python runs.

## 1. Overview

```mermaid
flowchart LR
    subgraph callers["Who asks for a vector"]
        imp["Import a PDF or<br/>YouTube video"]
        search["Search a topic"]
        feyn["Feynman answer check"]
        api["POST /api/v1/embedding/text"]
        redo["Re-embedding<br/>(after a model change)"]
    end

    subgraph main["Local Service, main thread"]
        le["localEmbedder<br/>chunk(texts) / embed(texts) / embedOne(text)"]
    end

    subgraph worker["Worker thread"]
        engine["Tokenizer + ONNX Runtime<br/>+ int8 MiniLM model"]
    end

    imp --> le
    search --> le
    feyn --> le
    api --> le
    redo --> le
    le -- "texts" --> engine
    engine -- "one 384-value vector per text" --> le
    le --> db[("PGlite + pgvector<br/>embeddings table")]
```

The arrow into the database applies to import, search and re-embedding. The Feynman check and `/text` only use the vectors in memory.

## 2. Import: from a source to stored vectors

```mermaid
flowchart TD
    start(["Learner adds a source to a topic"]) --> save["Save the input set row"]
    save --> type{"Content type?"}

    type -- "media" --> none(["No embedding"])
    type -- "PDF file" --> read["Read the file from the data folder"]
    type -- "YouTube" --> caps["Take the caption segments"]
    type -- "anything else" --> bad(["400: no strategy for this type"])

    read --> extract["Extract text, page by page"]
    extract --> clean["Collapse repeated spaces and newlines,<br/>trim, drop empty pages"]
    clean --> empty{"Any page left?"}
    empty -- "no" --> e400(["400: no text in the PDF"])
    empty -- "yes" --> pages["One text per page"]

    caps --> merge["Merge captions into sentences"]
    merge --> sents["One text per sentence"]

    pages --> split["Cut into passages of at most<br/>128 tokens (localEmbedder.chunk)"]
    sents --> split
    split --> embed["localEmbedder.embed(passages)"]

    embed --> rows["Build one row per passage:<br/>vector, model id, embedded text,<br/>page number or start time"]
    rows --> tx[("Insert in one transaction,<br/>200 rows per statement")]
    tx --> ok(["Stored"])

    embed -. "model cannot load or run" .-> e503(["503 with what to do"])
```

A source that cannot be embedded is not added: whatever the reason, the Local Service removes the input set row again, and the UI removes the lesson it had just made for the source.

The model reads at most 128 tokens of a text, so longer pages and sentences are cut into passages first (`embedding/chunking.ts`), in the worker, counting with the model's own tokenizer, start and end tokens included:

- A passage is as many whole sentences as fit. A sentence that is too long on its own is cut between lines, then words, then characters, so text without spaces is split too and nothing is dropped.
- A passage never spans two PDF pages, so each row has one page number.
- A transcript passage never spans two merged sentences. Its start time is that of the caption it starts in.

## 3. Inside the embedder

### 3a. Loading, once, on first use

```mermaid
flowchart TD
    req(["embed(texts)"]) --> zero{"Empty list?"}
    zero -- "yes" --> ret(["Return an empty list, load nothing"])
    zero -- "no" --> ready{"Worker ready?"}
    ready -- "yes" --> send["Send the texts to the worker"]
    ready -- "no" --> spawn["Start the worker thread"]
    spawn --> verify["Check size and SHA256<br/>of the 3 model files"]
    verify --> load["Load tokenizer and ONNX session,<br/>check ONNX Runtime is 1.23.2"]
    load --> warm["Run one warm-up inference"]
    warm --> send

    verify -. "missing or changed file" .-> fail
    load -. "load error or wrong version" .-> fail
    warm -. "bad output" .-> fail
    fail(["503 EmbeddingUnavailable<br/>the next call tries again"])
```

### 3b. Text to vector, in the worker

```mermaid
flowchart TD
    q["Requests are handled one at a time"] --> chunk["Split the texts into groups of 16"]
    chunk --> nfc["Normalize each text to NFC<br/>(keeps Vietnamese accents)"]
    nfc --> tok["Tokenize: start id 0 + up to 126 tokens + end id 2"]
    tok --> pad["Pad to the longest text in the group"]
    pad --> run["Run the model (CPU, 2 threads)<br/>one hidden state per token"]
    run --> pool["Average over the real tokens only<br/>(padding ignored)"]
    pool --> norm["Scale to length 1 (L2)"]
    norm --> check["Check: 384 finite values, length 1"]
    check --> out(["Vectors, in the order of the texts"])
```

The same text embedded alone and inside a group gives slightly different vectors (cosine about 0.991). The Python service behaved the same way.

## 4. Search one topic

```mermaid
flowchart TD
    q(["Query + topic id"]) --> emb["embedOne(query)"]
    emb --> filter["Take only this topic's vectors<br/>made by the same model"]
    filter --> dist["Cosine distance to every one of them<br/>(exact, no approximate index)"]
    dist --> best["Keep the closest passage<br/>of each page or start time"]
    best --> sort["Sort, closest first, ties by id"]
    sort --> top(["Top k (default 5) pages or times<br/>similarity = 1 - distance"])
```

## 5. Re-embedding after a model change

The model id stored with each vector is `paraphrase-multilingual-MiniLM-L12-v2@86741b4e/onnx-int8/ort-1.23.2/chunk-128`. Changing the model, its file, `onnxruntime-node` or the passage size changes the id.

Rows made before passages (#84) lack `/chunk-128`, so they are redone here: the stored text is cut, and a row holding a whole page becomes one row per passage with the same page number. A transcript row cut this way keeps its one start time for every passage (captions are not stored with vectors); adding the video again gives each passage its own time. Website vectors have no stored text and are not redone.

```mermaid
flowchart TD
    open(["Local Service opens the database"]) --> bg["Start in the background<br/>(serving does not wait)"]
    bg --> count{"Vectors with another model id?"}
    count -- "none" --> done(["Done, the model is not loaded"])
    count -- "some" --> batch["Read the next 64 rows"]
    batch --> more{"Any rows?"}
    more -- "no" --> fin(["Done"])
    more -- "yes" --> emb["Cut their stored text into passages<br/>and embed them (outside any transaction)"]
    emb --> write[("Replace the rows, one per passage,<br/>in one transaction")]
    write --> batch

    emb -. "error or app closing" .-> later(["Stop. The remaining rows keep the old id<br/>and are redone at the next launch"])
```

While a row still has the old id, search leaves it out.

## Where to look in the code

All paths are under `apps/api/src`.

| Step | File |
|---|---|
| Import entry point | `services/inputSet/inputSet.service.ts` |
| PDF and YouTube strategies | `services/embedding/v1/strategies/` |
| Search by query | `services/embedding/v1/BaseEmbeddingStrategy.ts` |
| Worker start, retry, errors | `embedding/localEmbedder.ts` |
| Model files and checksums | `embedding/model.ts` |
| ONNX session and grouping | `embedding/engine.ts` |
| Tokens, pooling, normalization | `embedding/encoding.ts` |
| Cutting text into passages | `embedding/chunking.ts`, `services/embedding/v1/transcriptSentences.ts` |
| Insert and search SQL | `repositories/embedding/embedding.repo.ts` |
| Re-embedding | `services/embedding/reembedding.ts` |
