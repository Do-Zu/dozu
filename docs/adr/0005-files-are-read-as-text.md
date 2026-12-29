# Files are read as text; no speech or document conversion

The Desktop App only extracts text from what the Learner brings in: PDF content and YouTube transcripts. Speech-to-text is dropped, and so is converting documents or web pages into PDFs. The existing code used Whisper, a LibreOffice-based converter (Gotenberg) and headless Chromium for this; leaving them out removes the largest native binaries that would otherwise have to be bundled and launched on every platform. PDF text is extracted with a library that runs inside the Desktop App.

## Update 2026-12-29: voice input is allowed

Speech-to-text comes back for one purpose: a stuck Learner can speak instead of typing on the lesson whiteboard (issue #185, [voice-input.md](../voice-input.md)). The rest of this decision stands: files are still read as text, no audio or video material is transcribed, and nothing is converted to PDF.

What makes it different from what was dropped:

- **Nothing is added to the installer.** The model (Whisper small, quantized, about 250 MB) is downloaded only when the Learner asks for it, and can be deleted in Settings.
- **No new runtime or binary.** It runs on the `onnxruntime-node` the app already ships for embeddings (ADR 0006), in a worker thread of the Local Service.
- **Audio stays on the computer** and is not written to disk. It is never sent to the Provider; only the text the Learner sends is.

Accuracy on real Vietnamese and English speech is **unverified**. The model needs up to about 3 GB of memory while it works.

