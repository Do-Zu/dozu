# The techniques behind "Why it works"

How the explaining player is built, and why each part is done that way. What the learner sees, step by step, is in [lesson-explain-flow.md](lesson-explain-flow.md). The feature is a trial that learners don't see yet.

Two ideas carry the design: **the AI writes the words and the moves, and code does everything that can be computed or checked**; and **everything that arrives is only ever added**, so the tutor can talk while the AI is still writing.

```mermaid
flowchart TB
    prompt["<b>Grounded prompt</b><br/>The lesson's own lines with<br/>their times; plan first"]
    ai(["<b>Learner's AI provider</b><br/>Writes JSON objects,<br/>one after another"])
    parser["<b>Incremental JSON parser</b><br/>Gives out each object when<br/>its last brace arrives"]
    checks{"<b>Schema and<br/>rule checks</b>"}
    repair["<b>One repair request</b><br/>Good steps kept,<br/>problems listed"]
    sse["<b>Server-sent events</b><br/>plan, step, step, done"]

    store["<b>Append-only store</b><br/>A step is added at the end,<br/>never changed"]
    layout["<b>Automatic layout</b><br/>Rows, and arrows by<br/>cheapest path"]
    engine["<b>Playback as a<br/>pure reducer</b><br/>telling, ended, whole"]
    voice["<b>Word clock</b><br/>The voice's own word events,<br/>or a timer"]
    scene["<b>Scene as a pure function</b><br/>layout + position<br/>= what is on the board"]
    draw["<b>React Flow and a<br/>computed camera</b><br/>Text stays readable"]

    prompt --> ai
    ai -->|"text stream"| parser --> checks
    checks -->|"fails once"| repair --> ai
    checks -->|"passes"| sse
    sse -->|"Local Service to web page"| store
    store --> layout
    store --> engine
    engine -->|"sentence to say"| voice
    voice -->|"word reached"| engine
    layout --> scene
    engine -->|"position"| scene
    scene --> draw

    classDef service fill:#dbeafe,stroke:#1d4ed8,color:#1f2937
    classDef outside fill:#fde68a,stroke:#b45309,color:#1f2937
    classDef web fill:#ede9fe,stroke:#6d28d9,color:#1f2937
    class prompt,parser,checks,repair,sse service
    class ai outside
    class store,layout,engine,voice,scene,draw web
```

**Blue** is the Local Service (Node), **yellow** is the learner's AI provider, and **purple** is the web page.

## Why each technique

| Technique | The problem it solves | Where |
| --- | --- | --- |
| **Grounded prompt, plan first** | The AI must explain this lesson, not the topic in general. It quotes the lesson with a time or page, and plans every step before it writes one. | `explain/prompts.ts` |
| **Incremental JSON parser** | Waiting for the whole reply would take too long. Counting braces gives the first step while the next is being written, wherever the chunks are cut. | `explain/parser.ts` |
| **Schema, then rule checks** | The reply can be valid JSON and still be wrong. Zod checks the shape. Code then looks for each quote at its place in the lesson, and checks the language, words a voice reads badly, and that arrows join things already on the board. | `explain/format.ts`, `explain/checks.ts` |
| **Small slips mended, one repair request** | Each request uses the learner's quota. Slips with one clear meaning are mended in code. Anything else gets one more request that keeps the good steps. | `explain/checks.ts` (`repairStep`), `explain/session.ts` |
| **Server-sent events** | The page needs each step as soon as it passes. Closing the page ends the connection, and an `AbortController` then stops the provider. | `lessonBoard.controller.ts`, `lessonBoard.service.ts` (web) |
| **Append-only layout** | A board that rearranges itself while someone is reading it is confusing. New things go in free places or a new row, and arrows go around what is already drawn. | `arrivingLayout.ts` |
| **Arrows by cheapest path** | An AI is poor at coordinates, so it gives none. Each arrow takes the route with the fewest bends, then the shortest, and never runs through a thing it doesn't join. | `layout.ts` (`route`) |
| **Playback as a pure reducer** | Pause, speed, next, repeat and jump must never disagree. Every action turns one state into the next, and waiting for a late step is simply another state. | `engine.ts` |
| **Voice as the clock** | Captions, drawing and sound must stay together. The Windows voice says which word it has reached, and that word drives everything else. If the voice fails, a timer goes on from the same word. The downloaded Dozu voice has no word events, so its words are estimated from the sentence's length and punctuation against the length of the sound, and the next voice (Windows, then the timer) takes over from the same word if it lets the learner down. | `voiceSource.ts`, `readingSource.ts`, `wordTimes.ts`, `wordSource.ts` |
| **Scene as a pure function** | Jumping to a step or repeating it must always give the same board, so the board is computed from the position and not remembered. | `scene.ts` |
| **Computed camera** | The tutor frames what is being told, at a zoom where the text can be read. Only the whole picture, or one very large thing, may be smaller. With reduced motion it cuts instead of gliding. | `camera.ts`, `tutorCamera.ts` |

The `explain/` files are in `apps/api/src/services/whiteboard/`. The player's files are in `apps/web/src/components/whiteboard-player/`.

## How it is tested

Real replies, recorded from made-up lessons in English and Vietnamese, are replayed in the tests. The layout is checked after every step: nothing already drawn may move, things may not overlap, and arrows may not cross things they don't join. No test calls a real AI provider.

**What no check can tell** is whether an explanation is true or clear. That needs people to read it, and the AI's writing has not passed that test yet, which is why this is still a trial.
