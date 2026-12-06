"""THROWAWAY: reference vectors from services/embedding's real ModelManager (onnx-int8)."""
import json, os, sys, time
from pathlib import Path
HERE = Path(__file__).resolve().parent
os.environ["DOZU_EMBEDDING_BACKEND"] = "onnx-int8"
os.environ["DOZU_EMBEDDING_MODEL_PATH"] = str(HERE / "models")
sys.path.insert(0, str(HERE.parents[3] / "services" / "embedding" / "src"))
from app.core.model_manager import model_manager, settings
fx = json.loads((HERE / "fixture.json").read_text(encoding="utf-8"))
texts = [d["text"] for d in fx["documents"]] + [q["text"] for q in fx["queries"]] + json.loads((HERE / "edge-inputs.json").read_text(encoding="utf-8"))
t = time.perf_counter(); model_manager.load_model(); load = time.perf_counter() - t
single = [model_manager.embed_single(x) for x in texts]
batch = model_manager.embed_batch(texts).tolist()
ids = [e.ids for e in model_manager.tokenizer.encode_batch(texts)]  # padded per whole list; strip pads later
lens = [sum(e.attention_mask) for e in model_manager.tokenizer.encode_batch(texts)]
ids = [i[:n] for i, n in zip(ids, lens)]
# timing
import numpy as np
t = time.perf_counter(); [model_manager.embed_single(x) for x in texts]; per_single = (time.perf_counter() - t) / len(texts) * 1000
b32 = (texts * 2)[:32]
model_manager.embed_batch(b32); t = time.perf_counter()
for _ in range(5): model_manager.embed_batch(b32)
per_b32 = (time.perf_counter() - t) / 5 / 32 * 1000
import onnxruntime
out = {"texts": texts, "single": single, "batch": batch, "tokenIds": ids, "threads": settings.THREADS,
       "onnxruntime": onnxruntime.__version__, "loadSeconds": load, "msPerTextSingle": per_single, "msPerTextBatch32": per_b32}
(HERE / "out" / "python-ref.json").write_text(json.dumps(out), encoding="utf-8")
print(json.dumps({k: out[k] for k in ["threads", "onnxruntime", "loadSeconds", "msPerTextSingle", "msPerTextBatch32"]}))
