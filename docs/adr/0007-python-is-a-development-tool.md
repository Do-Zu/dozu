# Python is a development tool, not a runtime dependency

The Desktop App ships no Python. AI models reach it as ONNX or GGUF files with recorded checksums and run in the Local Service (Node) today, or later in a Rust or Go sidecar started by the Desktop App's sidecar supervisor. Training, fine-tuning, conversion and quantization happen in Python tooling outside the installer. Bundling Python would mean building it on each OS, signing every library on macOS, antivirus false positives on Windows and another process at launch; the embedding prototype showed the same model gives identical vectors from Node.

## Considered Options

- Keep the FastAPI embedding service as a PyInstaller sidecar: works today (~291 MB, ready in 2.3 s) but carries the costs above on all three OSes.
- Rust is preferred over Go for a future AI sidecar because of its inference ecosystem (ort, candle, tokenizers, llama.cpp bindings).

## Consequences

- New model architectures arrive later, once ONNX or GGUF support exists.
- On-device training or fine-tuning is out of scope.
