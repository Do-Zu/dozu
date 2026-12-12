# Set up the embedding model for development

The Local Service computes embeddings itself with the int8 `paraphrase-multilingual-MiniLM-L12-v2` model. The model files are **not in git** (about 127 MB), and **`pnpm dev` does not download them**. Fetch them once per clone or worktree.

## Without the model

The API starts and works as usual. The first request that needs a vector (importing a PDF or YouTube video, searching a topic, the Feynman check) answers **503**, and the message names the missing file.

## Get the model

Run one of these from the repo, after `pnpm install`.

Download from Hugging Face (about 127 MB, at a pinned revision):

```powershell
pnpm --filter api-services model:fetch
```

Or copy from a folder that already has the files, with no download:

```powershell
pnpm --filter api-services model:fetch -- --from <folder>
```

`<folder>` must contain these three files:

```
onnx/model_quint8_avx2.onnx
tokenizer.json
tokenizer_config.json
```

The files go to `apps/api/models/paraphrase-multilingual-MiniLM-L12-v2/`. Each one is checked against its recorded size and SHA256. Files that are already correct are skipped, so running the command again is safe.

## Check that it works

Start the API:

```powershell
pnpm dev:api
```

In a second terminal, embed one sentence (use your `PORT` if it is not 3333):

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3333/api/v1/embedding/text -ContentType 'application/json' -Body '{"text":"hello"}' | ConvertTo-Json -Depth 4
```

The answer has the model id, `384` dimensions and the vector. The model loads on this first request.

To see the state of the model without loading it:

```powershell
Invoke-RestMethod http://localhost:3333/api/v1/embedding/status | ConvertTo-Json -Depth 4
```

It reports `idle`, `loading` or `ready`, and the last load error if there was one.

## Share one copy between worktrees

Point `DOZU_EMBEDDING_MODEL_DIR` at a model folder that is already filled, using its full path:

```powershell
$env:DOZU_EMBEDDING_MODEL_DIR = "D:\path\to\paraphrase-multilingual-MiniLM-L12-v2"
```

It applies to that terminal. Start the API from the same terminal with `pnpm dev:api`.

## Other settings

| Variable | Meaning | Default |
|---|---|---|
| `DOZU_EMBEDDING_MODEL_DIR` | Folder that holds the model files | `apps/api/models/<model name>` |
| `DOZU_EMBEDDING_THREADS` | CPU threads for the model, 1 to 8 | 2 |
| `DOZU_REQUIRE_EMBEDDING_MODEL` | Set to `1` to make tests fail, not skip, when the model is missing | unset |

## Docker and the packaged app

- **Website Docker image:** `docker build` fetches the model itself.
- **Packaged Desktop App:** the files are read from `<resources>/models/`. Shipping them in the installer is issue #86.

## Problems

| Message says | Do this |
|---|---|
| A model file is missing | Run `model:fetch` |
| A file does not match its recorded SHA256 | Run `model:fetch` again; it replaces the bad file |
| The model could not be loaded | Check that `pnpm install` finished. On Windows, `onnxruntime-node` needs the Visual C++ runtime |
| `model:fetch failed` while downloading | Run it again, or copy with `--from` |

A failed load is not remembered: fix the cause and send the request again. No restart is needed.

See also: [how embedding processing works](embedding-flow.md) and the [module README](../apps/api/src/embedding/README.md).
