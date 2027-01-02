# A downloaded voice that reads explanations aloud

The whiteboard player reads each sentence of an explanation with a voice installed in Windows. Many computers have no Vietnamese voice, so Vietnamese explanations play in silence. Dozu offers a voice the Learner can download once. It runs on their computer.

The screens were approved on 2027-01-02. This is the plan for building them.

## Which voice reads

For the language of the explanation, the first that exists:

1. **The Dozu voice**, if the Learner has downloaded it.
2. **A Windows voice** for the language.
3. **Captions only**, on the timer, as today.

Dozu chooses by itself. Mute, speed, pause, "Show me again" and reduced motion work the same with all three.

It belongs to the "Why it works" trial and has the same switch (`apps/web/src/lib/whiteboard-explain.ts`). With the trial off, Settings keeps its "Voice input" tab and nothing about reading aloud is shown.

## The model

| | |
| --- | --- |
| Model | Supertonic 3, `Supertone/supertonic-3` at revision `3cadd1ee6394adea1bd021217a0e650ede09a323` |
| Files | The four ONNX files, `tts.json`, `unicode_indexer.json`, the voices F1, F2, M1, M2, and `LICENSE`: about 400 MB |
| Runs on | The `onnxruntime-node` the app already pins (ADR 0006), in a worker thread of the Local Service |
| Kept in | `<data folder>/voice-models/`, in its own folder |
| Quality | 8 steps, which is what the Learner heard in the samples |
| Speaking speed | 1.05 for English, 1.4 for Vietnamese. Vietnamese at 1.05 dropped or repeated 11 to 37% of the words; at 1.4, 0 to 5% |

Measured on one computer (16 logical processors, 32 GB): load 1.1 s, a sentence of 14 words 1.7 to 2 s, a sentence of 28 words 2.6 to 3.7 s, about 570 MB at the peak. Every sentence took less time to make than to say, so the next one can be made while this one is read.

**Licence.** The weights are under BigScience Open RAIL-M; the sample code they come with is MIT. So: `LICENSE` is downloaded with the model, the popup and Settings link to it and say the voice is made by a computer, and adapted code keeps its MIT notice. The licence forbids using the model to provide medical advice. **What that means for health lessons must be settled before the trial is turned on for Learners.**

## How it works

```
Player                                   Local Service
  sentence being told, and the next  -->   /api/v1/reading-voice/speech   { text, language, voice }
  plays the sound, shows the words   <--   WAV, made by a worker thread, never written to disk
```

- **Ahead of time.** The player asks for the next sentence while this one is read, and for the first sentence of a step as soon as it has the step. When a step ends with a question ([whiteboard-step-questions.md](whiteboard-step-questions.md)), the question is made ahead of the step's last sentence, and then, while the question waits for a tap, the reason and the sentence that helps, so a tap is answered without the silence of making it. The model is loaded when an explanation opens, and unloaded after two minutes without work.
- **Words follow the sound by estimate.** This model does not say when each word is spoken. The length of the sound is known, so each word gets a share by its length, with a pause after punctuation. Silence at both ends is cut.
- **Speed and pause** change the playing of the sound that is there. Nothing is made again.
- **Numbers** are spelled out for the voice ("2024" came out garbled in Vietnamese). The captions keep the digits.
- **Too slow or broken.** A sentence that is not ready in time, or fails, goes to the next voice in the order. After two in a row, so does the rest of the explanation, and the player says so once. It never gets stuck.
- **Text stays on the computer**, and so does the sound.

### The Local Service side (step 1, built)

Routes under `/api/v1/reading-voice`: `GET /status`, `POST /download`, `DELETE /download`, `DELETE /model`, `POST /speed-test`, `POST /load` and `POST /speech`. Status has the shape of voice input's, for a model of 400 MB that needs 700 MB free and about 600 MB of memory.

- `POST /speech` takes `{ text, language: 'en' | 'vi', voice: 'F1' | 'F2' | 'M1' | 'M2', priority?: 'now' | 'ahead' }` (text of 1 to 2000 characters) and answers `audio/wav` with `X-Speech-Weights`: one number for each whitespace-separated word of the text, the letters and digits said for it (a number counts its spelled-out letters). The player maps the length of the sound back to the captions with them. A request with nothing to say (only emojis or marks) gets 0.1 s of silence.
- One request is made at a time; `now` is served before `ahead`, and a request whose caller has gone is taken out of the queue at once or stopped between two denoising steps.
- Loudness is levelled to -21 dBFS over the speech (the four voices come out between -25 and -23), and silence is cut at both ends, about 40 ms is left.
- Numbers: Vietnamese uses "linh" ("một trăm linh năm"), "tư" after "mươi", "không trăm" inside a group ("hai nghìn không trăm hai mươi tư"), decimals with a comma read digit by digit ("một phẩy năm"), dots as thousands. English reads digits badly too (`3-5`, `2nd`, `1.5 percent` and `100°C` came back wrong), so it is spelled as well: years in pairs, ordinals, "point", "percent", "to", "degrees Celsius".
- Heard back by Whisper (the app's own voice input): no word was dropped in 16 sentences on four voices, numbers included. A few words differed in Vietnamese (one "ba mươi lăm" came back as "ba 15"); whether the voice or the listener is to blame is not known.

## Getting it

- With no voice for the language, the speaker button of the player becomes **Get a voice**.
- The popup shows the size, the memory and what this computer has. Less than 700 MB free turns Download off. A weak computer (the same rule as voice input) is warned and may still download.
- The explanation goes on with captions during the download ("Keep watching"), and the button shows the percent. When the voice is ready it starts with the next sentence, and a note offers **Choose a voice**.
- Four voices, each with Listen: Female 1 (the default), Female 2, Male 1, Male 2. The choice is kept on this computer.
- **Settings > Voice** (was "Voice input") says which voice reads each language, and has download, Listen, speed test and delete. Voice input is below it, unchanged.

The voice input model and this one are separate downloads and can be deleted separately.

## Steps

1. Local Service: make the existing downloader serve any model, then the speech engine (text preparation, numbers, the four networks), its worker, the service and the routes. Tests use a fake runtime and download nothing.
2. Web: the reading voice store and client, the choice between the three voices, the word clock over a played sound.
3. Player: Get a voice, the percent, the ready note, the too-slow note.
4. The popups and the Settings tab, in English and Vietnamese.
5. ADR 0005, glossary, voice input, explanation flow and player documents.
6. Checks: tests, types, lint, then the real model in the built Local Service and a walk through every screen.

## Not decided here

- Turning any of this on for Learners.
- Word-by-word timing that is measured and not estimated.
- Other languages, other models.
