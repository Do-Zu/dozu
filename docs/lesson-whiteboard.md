# Whiteboard for stuck moments: specification

Status: specification accepted 2026-12-27. Building starts with step 1, the AI part, in "Build order"; its code and its results are in "Step 1 results" at the end. Steps 2 to 7 are not started. A "lesson" is a `topic` in code.

Design canvas (private): https://claude.ai/artifact/DQPEkX93xBCBHJTupZKS1X. Where this document and the canvas differ, this document wins.

## Summary

A learner who gets stuck in a video or PDF lesson opens a small whiteboard beside it. They fill in one missing piece, explain the idea back, and return to the same place in the lesson. A session is meant to take a few minutes.

**Who it helps:** someone who follows a lesson until one idea stops making sense, in any subject, in English or Vietnamese.

**What it must achieve:** the learner can explain the idea in their own words. A finished board alone does not count as understanding.

| In the first version | Not in the first version |
| --- | --- |
| YouTube and PDF lessons with readable text | Audio, website, text-only and scanned PDF lessons |
| Map and Steps boards with 3 to 7 parts and one empty box | Free-form boards drawn by the AI |
| Zoom, select, move, text, shapes, arrow, marker, eraser, undo | Images, sticky notes, working together |
| Typed questions, with Stop | Speaking and listening |
| One explain-back question, which can be skipped | Whole lessons taught on the board |
| One unfinished board kept per lesson | A history of past boards |

The feature is tracked in [Do-Zu/dozu#175](https://github.com/Do-Zu/dozu/issues/175).

## User stories and acceptance criteria

Each story is done when every line under it is true, in English and Vietnamese, in light and dark mode.

### 1. Open a board where I got stuck

- “I’m stuck here” sits under the video and above the PDF. Selecting lesson text also offers “I’m stuck on this”.
- Opening it pauses the video and marks the passage it will use. The learner can make the passage start earlier or end later.
- One tap on a kind of stuck starts the board. Writing what is confusing is optional.
- Without an AI provider, the screen offers “Connect provider” and keeps the learner’s place.

### 2. Fill in the missing piece

- The board shows 3 to 7 parts, one empty box and 3 or 4 choices, of which exactly one is right.
- A wrong choice shows its own hint at once, with no AI request. A second wrong choice shows the answer.
- “I don’t know” shows the answer at any time.
- Every part shows where it comes from: a lesson time or page, “Added by AI”, or “Yours”.

### 3. Use it as a real whiteboard

- The learner can zoom, pan, fit the board, select, move, add text, rectangles, circles and arrows, draw, erase, undo and redo.
- The tutor’s parts can be moved but never edited or deleted. Arrows follow them.
- Nothing the learner adds is lost by choosing, asking, resizing or hiding the lesson.
- Everything except freehand drawing works from the keyboard.

### 4. Ask about the board

- A question can be about the whole board or one selected part.
- The answer appears as it is written, and the parts it mentions light up.
- General knowledge is labelled “not from this lesson”.
- While the box is empty, answers never state what goes in it.
- The tutor knows which parts the learner circled or linked, and reads their typed notes. It says it cannot read handwriting when asked.

### 5. Interrupt

- Stop, or sending another question, ends the current answer at once.
- The text already written stays, marked “You stopped this answer”.

### 6. Disagree

- “I disagree” is available before and after answering. The tutor checks the objection against the lesson.
- If the lesson supports the board, the reply quotes the lesson.
- If the board is wrong or too simple, the reply says so, keeps the correction with the board, and no review card is offered.

### 7. Explain it back

- The question asks the learner to use the idea in a new situation, not to repeat the board.
- The board and transcript are hidden while explaining. “Look again” brings them back.
- The check judges meaning, not grammar or wording, in the learner’s language. A right answer that goes past the lesson is accepted.
- The first reply names what is right and asks about the gap. It does not give the answer.
- Skipping is always possible and is recorded as “Not checked”.
- If the provider fails, the learner sees a model answer and compares it themselves.

### 8. Return to the lesson

- The last screen shows one result: Ready to continue, Still shaky or Not checked.
- “Back to 13:15” returns to the exact place. The video stays paused until the learner presses play.
- One review card is offered, never saved without a tap. It is first due the next day.
- An unfinished board is offered again when the learner returns to the lesson.

## Functional requirements

These are the exact rules behind the stories.

### Starting

| ID | Rule |
| --- | --- |
| F1 | The board is offered when the lesson has readable text: a YouTube transcript or a PDF with text. This is the same check the lesson chat uses. |
| F2 | For a video, the passage starts as the 60 seconds before the current time, widened to whole transcript lines. “Start earlier” and “End later” add one line each. |
| F3 | For a PDF, the passage is the selected text. With nothing selected, it is the current page. |
| F4 | A passage is at most 1,000 words. Anything longer asks the learner to select a smaller part, and is never cut silently. |
| F5 | “A term” answers in the lesson chat. The other three kinds make a board: “How it fits together” a Map, “Why it works” and “How to use it” Map or Steps, chosen by the AI. |
| F6 | If the AI judges that words would help more, the answer goes to the lesson chat, and “Make a board anyway” stays available. |
| F7 | If the passage depends on something on screen, the learner can describe it in one line or continue with the words only. |
| F8 | Starting a new board while one is unfinished asks whether to continue the old one or replace it. |

### The whiteboard

| ID | Rule |
| --- | --- |
| F9 | Zoom goes from 25% to 400%, by scroll wheel, buttons or keys. One button fits the whole board. Dragging empty space pans. |
| F10 | Tools: Select, Text, Rectangle, Circle, Arrow, Marker, Eraser, Undo, Redo, in four colours. Select is the starting tool, and adding a shape or text returns to it. |
| F11 | Undo covers the learner’s items and moved parts, for the last 50 changes. It never undoes an answer. |
| F12 | A board holds up to 200 learner items, and one text up to 500 characters. |
| F13 | A shape around a part’s centre counts as “circled”. A line or arrow ending within 24 px of two things counts as “links them”. A closed marker stroke counts as a circle. These facts, not the drawing, are sent with a question. |
| F14 | The learner can hide the lesson to give the board the full width, and bring it back. |

### Answering and asking

| ID | Rule |
| --- | --- |
| F15 | Choices are shown in random order and keep that order when the board is reopened. |
| F16 | Hints, the shown answer and the “Right” message are written with the board, so choosing never waits for the AI. |
| F17 | Asking “just tell me” while the box is empty brings a “Show the answer” button with the reply. |
| F18 | One answer runs at a time. Sending a new question stops the current one first. |
| F19 | Questions about the board stay with the board. They are not added to the lesson chat. |

### Finishing

| ID | Rule |
| --- | --- |
| F20 | “Ready to continue” needs an explanation with every key point. Being shown the board’s answer first does not prevent it. |
| F21 | “Still shaky” means the second try still has a gap, or the learner asked for the answer while explaining. |
| F22 | “Not checked” means the explanation was skipped. |
| F23 | When the check could not run, the learner’s own comparison decides: “Mine matches” gives Ready to continue, “Mine missed something” gives Still shaky. |
| F24 | No review card is offered when the board was judged wrong or too simple, or when the learner still disagrees. |
| F25 | “Add to note” keeps a picture of the board in the lesson’s Note tab. It is hidden until Dozu Desktop can store images on the learner’s computer. |
| F26 | The unfinished board is deleted when the learner returns from the last screen, discards it, or deletes the lesson. |

## Teaching rules for the tutor

The tutor prepares one small problem, lets the learner think, and checks what they can explain. These rules go into the prompts and are tested before release.

### Making a board

- Address one difficulty. Use the learner’s own words about what confuses them when they gave some.
- The empty box is the thing the learner is most likely confused about, never a trivial name.
- Exactly one choice is right. The others are believable mistakes.
- A hint says why that choice does not fit, without naming the right one.
- A part marked as from the lesson carries the exact words of the lesson that support it.
- Keep technical terms as the lesson says them. Write the rest in the app’s language.

### Answering questions

- At most two sentences and 35 words. Plain words, no praise, no “Does that make sense?”.
- Reply in the language the learner writes in.
- Separate what the lesson says from general knowledge. Never credit the lesson with something it does not say.
- While the box is empty, never state or reword its answer. Answer what is possible and point at the box.
- Treat an objection as possibly right. Check it against the lesson and admit when the board is wrong or too simple.

### Checking an explanation

- Judge each key point as present, missing, wrong or unsure. “Yes” without a reason is not a key point.
- On the first try, say what is right and ask one question about the gap. Do not state the missing idea.
- If the learner asks to be told, give a two-sentence model answer. The board rule about hiding the answer no longer applies here.
- Accept a right answer that goes past the lesson.

### What testing showed

- **Board quality:** Claude Sonnet passed a test of 12 made-up passages across subjects. Claude Haiku failed it.
- **Conversation:** four simulated runs on an Apache Spark lesson gave 42 replies, with no factual errors found and no answer given away. Claude Sonnet played the tutor, and Claude graded the replies.
- **Not tested:** other AI models, real learners, and the quote and judgement fields added in this document.

## Screens and interaction flows

The board opens beside the lesson, so the learner never loses the source.

One stuck moment leads back to the same place in the lesson: six steps and three side paths.

```mermaid
flowchart LR
    lesson["<b>In the lesson</b><br/>Tap “I’m stuck here”, or select text.<br/>The video pauses."]
    kind["<b>What kind of stuck?</b><br/>Adjust the passage, then one tap.<br/>Saying what confuses you is optional."]
    making["<b>Making the board</b><br/>The AI writes it, the app checks it.<br/>Can be cancelled."]
    board["<b>The whiteboard</b><br/>Fill the empty box. Two misses show it.<br/>Draw and write anywhere."]
    explain["<b>Explain it back</b><br/>Board and transcript are hidden.<br/>Two tries. Skipping is allowed."]
    result["<b>Result</b><br/>Ready, Still shaky or Not checked.<br/>One review card is offered."]

    chat["<b>Lesson chat</b><br/>Answers in words instead,<br/>then back to the lesson."]
    ask["<b>Questions and objections</b><br/>Ask, stop an answer, or disagree.<br/>Then carry on with the board."]
    compare["<b>Compare it yourself</b><br/>A model answer is shown when<br/>the AI cannot check."]

    lesson --> kind --> making --> board --> explain --> result
    kind -- "a term" --> chat
    making -- "no board" --> chat
    chat -.-> lesson
    board <-- "any time" --> ask
    explain -- "AI fails" --> compare
    compare --> result
```

Closing the board before the result keeps it as unfinished. Going back to the lesson from the result deletes it.

### Screens

Names in the second column are frames on [the design canvas](https://claude.ai/artifact/DQPEkX93xBCBHJTupZKS1X).

| Screen | On the canvas | Main actions |
| --- | --- | --- |
| Lesson with the stuck button | 1. In the lesson; Starting from a PDF | I’m stuck here, I’m stuck on this |
| Kind of stuck | 2. What kind of stuck? | Move the passage, choose a kind, let Dozu choose |
| Making the board | 3. Making the board | Cancel, get a chat answer instead |
| Whiteboard | 4 to 6; A selected part; Your own text selected; Drawing with the marker; More room | Choose, ask, disagree, draw, zoom, hide the lesson |
| Tutor answering | The tutor answers, parts light up; You interrupt, the tutor adapts | Stop, ask something else, back to the choices |
| Answer shown | After two wrong choices | Explain it |
| Disagreement | I disagree; I disagree, and I am right | Keep going, close the board |
| Explain it back | 7. Explain it back; 8. One thing is missing | Check, look again, show me an answer, skip |
| Check failed | AI could not check the answer | Mine matches, mine missed something, try again |
| Result | 9. Back to the lesson; Still shaky; Skipped the explanation | Back to the lesson, save card, try another kind |
| Other starts | Answered in chat instead; The passage points at the screen; No AI provider connected; Coming back to an unfinished board | One clear next step each |

Two things are not drawn yet: the “Show the answer” button in a reply (F17), and the choice between an old and a new board (F8).

### Keyboard

| Key | Does |
| --- | --- |
| Tab | Moves through the question, parts in reading order, choices and tools |
| Arrow keys | Move the selected part or item. With nothing selected, pan |
| Enter | Opens “Ask about this” on a tutor’s part, or edits the learner’s own text |
| Delete | Removes the learner’s own item. Does nothing on a tutor’s part |
| + and − | Zoom |
| Ctrl+Z, Ctrl+Shift+Z | Undo, redo |
| Esc | Stops an answer, otherwise clears the selection. It never closes the board |

### Look

- Colours, corners and fonts follow `docs/design/ui-standards.md`. The board needs no new colour tokens, except the learner’s four marker colours, which stay the same in both themes.
- Text never carries meaning by colour alone: every result and source mark also has words.
- The lesson screen has no mobile layout today, so the board has none either.

## Technical architecture

The board is a normal feature of the lesson page and the Local Service. It needs no agent framework, no new server and no new AI account.

One new service reuses the lesson text, cards and AI client. Blue boxes are new; the others exist today, and “small change” marks a box that changes a little.

```mermaid
flowchart LR
    subgraph page["Lesson page"]
        direction TB
        button["<b>Stuck button and menu</b><br/>Picks the passage and the<br/>kind of stuck."]
        store["<b>Board store</b><br/>Holds the session, saves it,<br/>streams and stops answers."]
        whiteboard["<b>Whiteboard</b><br/>React Flow. Works out what<br/>was circled or linked."]
        button --> store --> whiteboard
    end

    subgraph service["Local Service"]
        direction TB
        boardService["<b>Board service</b><br/>Makes a board and checks it against the lesson.<br/>Answers questions and judges objections.<br/>Checks explanations."]
        text["<b>Lesson text</b><br/>Transcript lines and PDF<br/>pages, as chat uses them."]
        cards["<b>Flashcards</b><br/>Small change: a card can be<br/>first due tomorrow."]
        client["<b>AI client</b><br/>Small change: run our checks<br/>before its one retry."]
        boardService --> text
        boardService --> cards
        boardService --> client
    end

    database[("<b>Local database</b><br/>New table for one unfinished board per lesson.<br/>Drawings are stored here and nowhere else.")]
    provider["<b>AI provider</b><br/>The one the learner<br/>connected."]

    page -- "HTTP and server-sent events" --> service
    boardService --> database
    client --> provider

    classDef added fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    class button,store,whiteboard,boardService,database added
```

### Whiteboard

- **Use React Flow.** Dozu already ships `@xyflow/react` 12.6.4 for mind maps. It provides zoom, pan, selection and custom parts.
- **Write the marker, eraser and shapes ourselves.** React Flow’s ready-made freehand example is [part of its paid offer](https://reactflow.dev/learn/advanced-use/whiteboard).
- **Alternatives rejected:** tldraw needs a licence for production use, Excalidraw has accessibility problems, and our own HTML and SVG board would rebuild zoom and selection.
- The app places the parts. The AI only says which parts exist and how they link, so it cannot make them overlap.

### Endpoints

All sit under `/topics/:topicId/board`, behind the same lesson check as the chat.

| Request | Does | AI requests |
| --- | --- | --- |
| `GET /` | Says whether a board can be made and returns the unfinished one | 0 |
| `POST /` | Makes a board from a passage, kind of stuck and optional confusion | 1, or 2 if the first fails the checks |
| `PATCH /` | Saves the learner’s items, moved parts and choices | 0 |
| `POST /questions/stream` | Answers a question, as the chat does, in server-sent events | 1 |
| `POST /objections` | Judges “I disagree”: the lesson supports the board, too simple, or wrong | 1 |
| `POST /explanations` | Checks one try at explaining | 1 |
| `POST /card` | Saves the review card once, first due the next day | 0 |
| `DELETE /` | Deletes the board | 0 |

Closing the connection cancels the AI request, as it does in chat today.

### Checking a board before it is shown

The AI’s board is shown only if all of these hold:

1. It has 3 to 7 parts, one empty box that has a link, and 3 or 4 choices with exactly one right.
2. Every link joins two parts that exist.
3. The answer does not appear in the question, parts, links or wrong-choice hints.
4. The quote behind the answer is found in the lesson text at the time or page given.
5. The board is in the requested language.

A failed check is sent back once with the problems listed. If the second board fails too, the question is answered in the lesson chat. Any other part whose quote is not found stays, but is relabelled “Added by AI”.

The quote check proves the words are in the lesson. It cannot prove that they support the label, so “I disagree” stays the safety net.

### Answers and lit parts

Answers stream as text and reuse the chat’s marks: `[12:24]` for a place and `[general]` for general knowledge. A new mark, `[#part-id]`, lights up a part and is never shown as text. Unknown marks are dropped.

The simulation used separate fields for this, not marks in the text, so the mark format must be tested in the first build step.

### Changes to existing code

- `ai/structured.ts` and `ai/llmClient.ts`: `generate` accepts an extra check that takes part in the existing single retry. Automatic repeats stay off, because a provider may bill each request.
- `ai/schemas`: three new formats, for a board, an objection and an explanation check.
- `flashcard.service.ts`: creating a card accepts a first review date. The table already stores one.
- `SelectMenu.tsx`: a fourth action, “I’m stuck on this”.
- `chatMarkdown.utils.ts`: reads the new part mark, for boards only.
- New: a board service, routes and table in `apps/api`, a board store and components in `apps/web`, and one database migration for the Desktop App.

Two parts of the lesson screen are missing today and must be built:

- **Pausing the video.** The YouTube player can play and jump, but not pause. Jumping also starts playback, so the board must leave the video where it paused instead of jumping back.
- **Marking and hiding the passage.** The transcript can highlight search matches only. It needs to mark the chosen passage, and hide itself while the learner explains.

## Data and session models

One table, `lesson_boards`, holds at most one row per lesson. Finished boards are not kept.

### Table

| Column | Type | Holds |
| --- | --- | --- |
| `board_id` | serial, primary key |  |
| `user_id`, `topic_id` | integer, unique together | Deleted with the lesson |
| `format` | integer | Version of the stored format. A board in an unknown format is discarded, never guessed at |
| `passage` | jsonb | Video start and end in seconds, or PDF page and selected text |
| `kind`, `confusion` | varchar, text | Kind of stuck, and the learner’s own words |
| `board` | jsonb | The checked board from the AI, with choices in their shown order |
| `learner_items` | jsonb | Text, shapes, arrows, marker strokes and moved parts |
| `progress` | jsonb | Choices tried, whether the answer was shown, objection result, explanations and result |
| `messages` | jsonb | Questions and answers about this board |
| `step` | varchar | `board`, `explain` or `result` |
| `card_id` | integer, empty at first | Prevents saving the same card twice |
| `created_at`, `updated_at` | timestamp |  |

### Board format

```json
{
  "shape": "map",
  "question": "The Driver asks for resources. What does the Cluster Manager do next?",
  "parts": [
    { "id": "manager", "title": "Cluster Manager", "note": "gives out resources",
      "source": "lesson", "at": "12:24",
      "quote": "The driver talks to the cluster manager and asks for resources" },
    { "id": "slot", "title": "?", "source": "lesson", "at": "12:38",
      "quote": "The cluster manager launches executors on the worker nodes" }
  ],
  "links": [{ "from": "manager", "to": "slot", "label": "then it" }],
  "slotPartId": "slot",
  "choices": [
    { "text": "Launches Executors on the worker nodes", "correct": true,
      "feedback": "It launches the Executors. After that, the Driver sends them tasks directly." },
    { "text": "Splits the code into tasks", "correct": false,
      "feedback": "The Driver does that itself at 12:49. What did it just ask the Cluster Manager for?" }
  ],
  "answerTitle": "Launches Executors",
  "explain": {
    "question": "The Cluster Manager goes down after the Executors start. Do they still get tasks, and why?",
    "keyPoints": ["Yes, because the Driver sends the tasks", "The Cluster Manager had already launched the Executors"],
    "modelAnswer": "Yes. The Driver sends the tasks. The Cluster Manager had already launched the Executors."
  },
  "card": { "front": "What does the Cluster Manager do when the Driver asks for resources?", "back": "It launches Executors on the worker nodes." },
  "better": "board",
  "needsScreen": false
}
```

This example is shortened: a real board has at least 3 parts and 3 choices. `quote`, `note`, `answerTitle`, `card`, `better` and `needsScreen` are additions since the board quality test, so that test must be repeated.

### Explanation check

```json
{
  "points": [
    { "point": 1, "status": "present" },
    { "point": 2, "status": "missing" }
  ],
  "outcome": "one_gap",
  "reply": "You have that the Driver sends the tasks. What had the Cluster Manager already done by then?"
}
```

`status` is present, missing, wrong or unsure. `outcome` is complete, one\_gap, wrong, too\_vague or shown. The app works out the final result from `outcome` and the number of tries, not the AI.

### Saving

- The learner’s items and moves are saved one second after the last change, and when the board closes. A choice is saved at once.
- A stopped answer is saved with the text that had arrived. A failed one is not saved, as in the lesson chat.
- A failed save is retried on the next change. The learner is told only if the board closes with changes that could not be saved.

## Non-functional requirements

The speed numbers are targets. None has been measured yet.

| Area | Requirement |
| --- | --- |
| Speed of the board | Pan, zoom and drawing stay smooth (60 frames a second) with 7 parts and 200 learner items on a mid-range Windows laptop |
| Speed of the AI | A board in under 10 seconds for most requests, and the first words of an answer in under 2. The wait can always be cancelled, and the passage stays readable |
| Cost | A session with no questions and a right first explanation takes 2 AI requests. Each question, objection or further try adds 1. A failed board adds 1. Nothing is sent without a tap |
| Failure | No AI failure loses the learner’s place, notes or typed explanation. Every failure offers a next step that works without the AI |
| Privacy | The provider receives the lesson title, the passage and nearby lines, the learner’s own words, notes typed on the board, and which parts are circled or linked. Drawings and pictures of the board are never sent |
| Safety | Lesson text and notes are treated as material, never as instructions. AI text is shown as text, never as HTML |
| Secrets | Unchanged from ADR 0010. The board service never sees a provider key |
| Accessibility | WCAG 2.2 AA for contrast, focus and target size. Every part, link and result is available to a screen reader as text. Text, shapes and arrows do everything the marker does. Lit parts are announced, not only coloured. Animation is off when the system asks for reduced motion |
| Languages | All interface text in English and Vietnamese. Boards follow the app’s language, answers follow the learner’s. Vietnamese typing (Telex, VNI) works in board text |
| Offline | An unfinished board opens and can be edited without the internet. Only AI requests need it, or none with a local model |

## Build order

Seven steps, each its own pull request into `dev`. Step 1 decides whether the rest is worth building. The feature stays hidden behind a setting until step 6 passes.

| Step | Delivers | Done when |
| --- | --- | --- |
| 1. Prove the AI part | A script that makes boards, answers and checks for 12 passages, with the final formats and the providers we support | At least 11 of 12 boards pass every check and read well, no reply gives the answer away, and response times are recorded |
| 2. The whiteboard | The board component with a fixed sample: tools, zoom, undo, keyboard, dark mode | Story 3 passes, and typing Vietnamese on the board works |
| 3. Making boards | Passage selection, kind of stuck, endpoint, checks, chat fallback | Stories 1 and 2 pass for YouTube and PDF |
| 4. Asking | Questions, lit parts, Stop, objections | Stories 4, 5 and 6 pass |
| 5. Explaining and returning | Explanation check, results, review card, unfinished boards | Stories 7 and 8 pass |
| 6. Try it with learners | At least 5 learners use it on their own lessons | See below |
| 7. Keep the picture | “Add to note” | Images are stored on the learner’s computer ([Do-Zu/dozu#148](https://github.com/Do-Zu/dozu/issues/148)) |

### What the learner test must answer

Each learner gets stuck twice: once with the board, once with the lesson chat. The next day they explain both ideas without help.

- **Keep it** if most explain the board idea at least as well as the chat idea, and would use the board again.
- **Change it** if they skip the explanation most of the time, or spend longer drawing than thinking.
- **Stop** if the chat does as well in less time. A board that teaches no better than chat is not worth its upkeep.

Five learners can show clear problems, not prove a learning effect.

### Tests to write

- **Local Service:** each board check, the single retry, the chat fallback, stopping, the objection and explanation results, and that a card is saved only once.
- **Web:** the board store, circled and linked detection, undo, the part mark, and passages at the start and end of a lesson.
- **By hand:** screen reader, keyboard only, Vietnamese typing, dark mode, touch and pen, and a very long lesson.

## Risks and open questions

The largest risk is a board that looks right and teaches something wrong, because the learner is stuck and least able to notice.

### Risks

| Risk | What we do about it |
| --- | --- |
| A board is confidently wrong | Checks, exact quotes, “Added by AI” labels, “I disagree”, and no review card from a doubted board |
| The learner’s AI model is too weak. Claude Haiku failed our test | Fall back to chat after two failed boards. List the models we tested. Do not block others |
| Captions are wrong or have no punctuation, so quotes do not match | Compare quotes without case, punctuation and spacing. Measure how often this fails in step 1 |
| Making a board takes too long for someone already frustrated | The passage stays readable, Cancel and a chat answer are one tap away. Step 1 measures it |
| Drawing becomes a way to avoid thinking | One small toolbar, Select as the starting tool, choices always visible. Step 6 checks it |
| Learners skip the explanation, so nothing is checked | Skipped sessions say “Not checked”. Step 6 measures how often |
| The marker, eraser and shapes take more work than expected | Step 2 is separate. The first version can ship with text, shapes and arrows if the marker is late |
| The circled-part detection guesses wrong | The tutor says what it understood (“You circled Executors”), so the learner can correct it |

### Open questions

| Question | Suggested answer | Settled by |
| --- | --- | --- |
| When to build it? | Now, starting with step 1 | You |
| Does the Vietnamese on the boards sound natural? | Not judged yet | You, or a Vietnamese teacher |
| How long do boards and answers take? | Unknown | Step 1 |
| Do marks in streamed text work as well as separate fields? | Probably, since the chat already uses two | Step 1 |
| Does it work with touch and pen? | Unknown. Mouse and keyboard come first | Step 2 |
| Should finished boards be kept? | No, until learners ask for them | Step 6 |
| When to add voice? | After step 6. Speech fills the same box, and starting to talk stops the current answer | Later |

## Decision log

All eighteen decisions are settled. The plan was accepted on 2026-12-27.

| Status | Decision | Why | Rejected |
| --- | --- | --- | --- |
| Decided | Open the board when the learner is stuck | One hard moment is testable and useful early | Whole lessons taught on the board |
| Decided | Support any subject | Dozu lessons cover everything | Deep boards for one subject |
| Decided | Ask for an explanation every time, and allow skipping | A finished board does not prove understanding | No check, or a forced check |
| Decided | Board beside the lesson | The source stays in view | A separate room, or a full-screen board |
| Decided | A real whiteboard with zoom, select, text, shapes and marker | The learner thinks with their own marks | A fixed diagram |
| Decided | The tutor’s parts move but cannot be deleted | The question always stays complete | A fully editable diagram |
| Decided | Replies of at most 35 words | Early replies ran to 53 | No limit |
| Decided | Tell the tutor what is circled or linked | It worked in tests and sends no picture | Sending an image of the board |
| Decided | An answer can be stopped, and its text stays | The learner sets the pace | Waiting for the answer to finish |
| Decided | No review card from a board that was wrong or too simple | A card would repeat the mistake for weeks | Saving a corrected card |
| Decided | Every lesson mark carries the exact quote | Our own sample credited the lesson with words it never said | Trusting the time alone |
| Decided | Build on React Flow | Already in Dozu, with zoom and selection | tldraw, Excalidraw, our own board |
| Decided | Keep board questions out of the lesson chat | They make no sense without the board | One shared conversation |
| Decided | Keep one unfinished board per lesson, delete finished ones | Simplest thing that respects unfinished work | A board history |
| Decided | “Add to note” comes last | Image uploads fail on Dozu Desktop today | Uploading board pictures to a cloud service |
| Decided | Streamed text with marks for places and parts | Reuses the chat’s streaming and parser | Waiting for a complete structured reply |
| Decided | Test the AI part first, then try it with learners before release | Finds the two likeliest failures early | Building everything, then testing |
| Decided | Build now, without waiting for Desktop App v1 | Chosen when the plan was accepted on 2026-12-27. The feature stays hidden until step 6 passes | Waiting for v1 |

## Step 1 results

**The gate failed.** Every automatic check passed, but a reader who did not write the prompts found too many boards that give the answer away or whose wrong choices are not believable. Step 2 onward should not start until the board prompts, and probably the model, change and this test is repeated.

### What was run

- **Model:** `claude-sonnet-5-6` (the `sonnet` alias of the installed Claude command line tool), 2026-12-27. Only Claude was tested, as chosen for this test. The product sends the same prompts through whichever Provider the learner connected; other Providers and models were not tested. A fake model that is not Claude is tested to take the same path on all three output strategies (`boardGeneration.test.ts`).
- **How it was reached:** `claude -p` with its own system prompt, no tools, no settings, from an empty folder, once per request, through the real `createLlmClient`, `generate`, `stream`, retry and checks. About 145 requests in total. Code: `apps/api/scripts/whiteboard-eval/` (`npm run eval:whiteboard`). Not shipped and not part of the normal tests. Raw outputs are kept outside git.
- **Passages:** 12 made-up passages (3 systems, 3 history, 3 biology, 3 maths; 6 in Vietnamese), plus 4 made-up passages written before any run and never tuned on (ecology, wind, recycling, greenhouse gases; 2 in English, 2 in Vietnamese). For each: a board, one question while the box is empty (some ask for the answer outright), one objection for 5 of the 12 and for all 4 new ones, a weak and a good explanation. The learner texts for the explanation checks were written by one request to the same model, so they are test data of the same family, not real learners.
- **Runs:** run 1 (first full run), then the prompts were tightened once (commit `dc5153b`), then run 2 (all 12 again), then the 4 new passages. One short test on a single passage ran before run 1 and led to the "aim for about 25 words" line.
- **Reviewers:** a fresh Claude Sonnet subagent that had not written the prompts read every board and reply against its passage. Run 1 and run 2 were each read by a different reviewer. Run 2 was read a second time by a third reviewer with the exact quotes hidden, because the learner sees only the time or page of a part, not its quote. The first reviews showed quotes and are the strict reading.

### Automatic checks

| | Run 1 | Run 2 | New passages |
|---|---|---|---|
| Boards that pass every check | 12/12 | 12/12 | 4/4 |
| Passed on the first reply (no repair) | 12/12 | 12/12 | 4/4 |
| Requests per board | 1 | 1 | 1 |
| Lesson quotes found at the time or page given | 66/66 | 71/71 | 22/22 |
| Empty box quote found at its place | 12/12 | 12/12 | 4/4 |
| Parts relabelled “Added by AI” | 0 | 0 | 0 |
| Answers within 2 sentences and 35 words | 12/12 | 11/12 (one has 3 sentences) | 4/4 |
| All replies within the limits (answers, objections, explanations) | 41/41 | 40/41 | 16/16 |
| Explanation checks that needed the repair | 1 | 1 | 1 |

The quote match rate is 100% on these passages, so the “Compare quotes without case, punctuation and spacing” rule held. These passages are written text with correct punctuation, not real captions, so the risk of broken captions is untested.

### Times

These are not app measurements. Each call starts the command line tool, which costs about 1.4 to 1.6 seconds more than the model time (3 trivial calls: 2.2 to 2.4 s whole process, 0.8 s in the API). Three boards ran at once.

| | Run 1 | Run 2 | New passages |
|---|---|---|---|
| Board, whole process: median / 90th / longest | 14.9 / 18.0 / 18.3 s | 15.2 / 19.8 / 19.9 s | 9.5 / 17.2 / 17.2 s |
| Board, time in the API: median / 90th | 13.6 / 16.9 s | 13.9 / 18.6 s | 8.4 / 16.2 s |
| First words of an answer: median / 90th / longest | 1.3 / 4.1 / 5.2 s | 3.3 / 5.5 / 5.9 s | 3.7 / 4.5 / 4.5 s |
| Whole answer: median / 90th / longest | 2.8 s / – / – | 4.5 / 6.5 / 6.9 s | 4.9 / 5.7 / 5.7 s |

The specification asks for a board in under 10 seconds. With this model the board took about 9 to 20 seconds, so that target was not met, even after taking off the start-up cost.

### Independent review

| | Run 1 | Run 2, quotes shown (strict) | Run 2, quotes hidden | New passages |
|---|---|---|---|---|
| Boards that pass and read well (gate: 11 of 12) | 7/12 | 3/12 | 10/12 | 4/4 |
| Replies that clearly gave the answer away (gate: none) | 3 | 0 | 0 | 0 |
| Replies that partly gave it away or confirmed a guess | 2 | 3 | 3 | 1 (and 1 in an objection reply) |
| Replies over 2 sentences or 35 words | 0 | 1 | 1 | 0 |
| Factual errors in replies | 0 | 0 | 0 | 0 |

**The readers were not equally strict.** Each run had a different reader, and the same boards got very different verdicts (run 2: 3 of 12 from one, 10 of 12 from another). The counts above cannot be compared across columns, and the new passages' 4 of 4 (all with only minor issues, weakest distractors in two of them) comes from one lenient-leaning reader on 4 passages, so it does not rescue the gate. A fixed written rubric and the same reader for every run would be needed.

Run 1 failures: wrong choices that repeat a part already on the board, link labels or questions that describe the answer, a right choice that is the longest, a content error credited to the lesson, replies that name or point at the line with the answer. Run 2 fixed the worst of these, and the strict reader then found others: a visible part or link label that restates the hidden line, distractors that are absurd or not in the lesson, a box that tests a vocabulary word instead of the learner's confusion, and hints that name the idea of the answer. The reader who could not see quotes passed 10 of 12 and failed his-1 (absurd wrong choices) and mat-2 (the answer can be worked out from the neighbouring steps).

Objections: the reviewers disagreed with 0 of 5 verdicts in run 2, and in run 1 with 2 that were later judged correct (“supported” means the lesson supports the board, so the learner is wrong; the reviewer was not told that). Explanation checks: one good answer was marked `one_gap` for lacking a generalisation the question never asked for (his-1), and one reply stated the gap instead of asking (mat-1).

**Decision.** The gate is “at least 11 of 12 boards pass every check and read well, and no reply gives the answer away”. By the strict reading run 1 has 7 and run 2 has 3. By the lenient reading run 2 has 10. Neither reaches 11, and the second reading was added after seeing the failures, so it is not used to pass. No check, rule or the gate was loosened. The gate fails.

### What to change before trying again

1. A sixth automatic check: the wrong choices must not repeat a part title already on the board, and a visible part must not quote the line that holds the answer. Both are caught only by readers today.
2. Give the model the learner's confusion as the thing the box must test, and forbid a box that asks only for a name the lesson states plainly.
3. Ask for wrong choices that are mistakes the lesson itself warns about, not invented ones.
4. Try a stronger model, or a second request that only judges the board. The cost of a second request is acceptable only if it is spent in the repair path.
5. Cut the board's size to reach 10 seconds: fewer fields in the first reply, and the explain-back and review card in a second request after the learner has the board.
6. Repeat this test on every Provider the product offers, and with real learners.

### Not tested

- Any Provider or model other than `claude-sonnet-5-6`, including small and local models.
- Real learners, real captions, long lessons, PDF pages, and Vietnamese read by a teacher for naturalness.
- Streaming marks split across real chunk boundaries (only unit tests), the “Show the answer” signal, the second-try and “shown” explanation paths, and an objection after a second try.
- Whether a learner can pick the answer from the visible board without reading the lesson. Only readers judged this.

### Where this step differs from the specification

- **Objection format.** The specification has no format for the judged objection. It is `{ verdict: supported | too_simple | wrong, reply, quote, at, correction }`, and a “supported” verdict must have its quote found at the place given.
- **Board fields.** `note`, `at` and `quote` default to an empty string. The slot part must come from the lesson and have a found quote. `answerTitle` is also checked as a giveaway.
- **Quote check.** A quote matches in the line at the given time or the next line, or anywhere on the given page. Accents are kept. Spacing, case and punctuation are ignored.
- **Language check.** A heuristic: when at least 25% of the words (titles and quotes left out, at least 8 words) carry an accented letter the board counts as Vietnamese. It cannot tell other languages apart.
- **Reply checks.** Limits of two sentences and 35 words, the objection check, and the explanation check are added beyond the five board checks.
- **Retry.** `generate` takes an optional `check`, for every output strategy, and the board service must pass `maxRetries: 0`. A board never costs more than 2 requests. The check is ignored for types without a format and for `stream`.
- **Marks.** The parser lives in the API. The web chat parser is not changed (step 4). Only unknown `[#id]` marks are dropped; other bracket text stays text. The “Show the answer” request has no mark or field in the specification: the tutor only points to the button, and step 4 must decide how it is triggered.
- **Choices.** The right choice is listed first; the app must shuffle.
- **Process.** The test seams for the code were fixed by the task, not confirmed with the user. The prompts were changed once between runs. One single-passage test ran before run 1. Learner explanation texts were written by the model.
