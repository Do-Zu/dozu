# Voice input on the lesson whiteboard

Issue #185. A stuck Learner can speak instead of typing. Speech becomes text in the answer box or the question box of
the lesson whiteboard; the Learner reads it, fixes it and sends it. Nothing is sent automatically.

It comes with the whiteboard and is always on.

> **Accuracy is unverified.** No test on real Vietnamese or English speech has given a usable result. The first trial
> was inconclusive (the recordings were muffled or silent), and the decision (2026-12-29) was to build without further
> model testing.

## What is in it

- One model: `Xenova/whisper-small`, quantized, at a pinned revision, run on the processor with the app's pinned
  `onnxruntime-node` (ADR 0006). Every file is checked against its recorded hash before use.
- Microphone button in the answer box and the question box. The first press opens a confirmation with the download size,
  the memory it needs and this computer's memory, free disk space and processor. Too little disk space turns Download
  off; a weak computer is warned and may still download.
- Download with progress, cancel and retry, then a speed test.
- Recording (stops at 1:00), transcription, editable text appended to what is already typed. Text over the box limit is
  kept and sending is off until it is shortened.
- Microphone denied and nothing heard messages. A warning while recording when no sound arrives.
- Settings > Voice input: size on disk, speed test, delete. With the "Why it works" trial on, the tab is called "Voice" and
  the reading voice ([whiteboard-reading-voice.md](whiteboard-reading-voice.md)) is above it; this section is the same.
- English and Vietnamese interface.

Out of scope: a larger model, transcription by the AI Provider, a spoken tutor reply.

## How it works

```
Web (renderer)                         Local Service
  MediaRecorder + level meter            routes /api/v1/voice
  -> decode to 16 kHz mono PCM16   -->     service: status, download, delete, speed test
  text back into the box           <--     transcriber: one worker thread
                                              silence check -> log-mel features -> encoder -> greedy decoder
```

- **Off the main thread.** The model runs in a worker thread, as embeddings do. It is loaded at the first
  transcription and unloaded after it has been idle.
- **Silence never reaches the model.** Audio with no speech-like energy returns "nothing heard": on silent audio
  Whisper invents text.
- **Loops are cut.** Greedy decoding can repeat itself; a repetition guard stops it and keeps one copy.
- **Up to 60 s.** Whisper reads 30 s at a time, so a longer recording is cut at its quietest point near 30 s.
- **Language** is detected, between English and Vietnamese only.
- **Audio is never written to disk** and goes nowhere but the Local Service on the same computer.
- **Model files** are in `<data folder>/voice-models/`. Cancelling or a failed download removes what arrived.

## Build steps

1. Speech engine in `apps/api/src/voice`: features, token decoding, silence check, splitting, greedy decoder with the
   repetition guard. Unit tests with a fake runtime.
2. Model manifest, download manager, device check, worker thread with idle unload, service and routes. Tests use a fake
   model and download nothing.
3. Web: voice store, recorder, button, popups, box states, Settings tab, messages in English and Vietnamese.
4. Desktop App: microphone permission.
5. ADR 0005, glossary, whiteboard spec.
6. Tests, type check, lint; measure the real model; walk the flow in a browser.

## Measured

One machine: Windows 11, 16 logical processors, 32 GB. One 6.3 s English sentence spoken by the Windows speech
synthesiser, which the model wrote out exactly. This shows the pipeline works; it says nothing about accuracy.

| ONNX Runtime memory options | Load | 6 s clip | 60 s clip | Peak added memory | Held after |
| --- | --- | --- | --- | --- | --- |
| Defaults | 1.8 s | 1.8 s | 7.5 s | about 3.6 GB | about 2.4 GB (whole process) |
| **No memory arena (used)** | 1.6 s | 2.9 s | 12.3 s | about 2.9 GB | about 0.6 GB (whole process) |

- No arena is slower and needs about 0.7 GB less at the peak. Turning off prepacking or lowering graph
  optimisation did not help. The encoder alone needs at least 2.6 GB with any option tried, so the peak cannot go much
  lower with this model.
- The UI says "about 3 GB" and suggests 8 GB. The speed test took 3 to 4 s for its 10 s clip.
- In the built Local Service the embedding model and the voice model ran in the same process. About 360 MB came back
  after the voice model sat idle.

## Choices made while building

- Silence is judged from the level of the audio, before the model. Very quiet speech can be reported as "nothing
  heard".
- A recording longer than 30 s is split into windows of at most 30 s.
- The speed test runs on a sound Dozu makes itself, so it does not need the microphone.
- Download needs 500 MB free (the reading voice needs 700 MB: the downloader and the device check are shared and take
  the need as a parameter). A computer is "weak" below 8 GB of memory or with fewer than 4 logical processors.
- Speed is "good" up to 5 s for 10 s of speech, "fair" up to 10 s, else "slow".
- The model is unloaded after 2 minutes idle.
- The microphone uses the browser's default sound processing.
- Leaving or switching the box cancels a recording. Leaving the page does not stop a download.

## Not verified

- **Accuracy on real Vietnamese or English speech.**
- A real microphone: the browser walk fed a synthetic sound in place of the microphone.
- The Desktop App window, including the Windows microphone permission.
- A weak computer and a full disk on real hardware (unit tests only).
- A failed download and retry in the browser (unit tests only).
