# Voice input on the lesson whiteboard

Issue #185. A stuck Learner can speak instead of typing. Speech becomes text in the answer box or the question box of
the lesson whiteboard; the Learner reads it, fixes it and sends it. Nothing is sent automatically.

It is behind the whiteboard setting (`NEXT_PUBLIC_DOZU_LESSON_WHITEBOARD=1`): with it off there is no microphone
button and no Settings tab.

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
- Settings > Voice input: size on disk, speed test, delete.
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

To be filled in after step 6.

## Not verified

To be filled in after step 6.
