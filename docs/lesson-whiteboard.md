# Whiteboard for stuck moments: specification

Status: specification accepted 2026-12-27. On 2026-12-28 the learner stopped choosing from prepared answers and types an answer in their own words; this document describes that format everywhere except the two results sections that report the earlier format (“Step 1 results” and “Step 1 retest”). Step 1, the AI part, is built and tested three times (its code and its results are at the end), and **its gate was not passed**: after the third test the boards and the answer checks passed but the replies did not. On 2026-12-28 the user decided to go on to step 2 anyway and to fix the replies in step 4; see “Step 1, third test” and “Build order”. Steps 2 (the board component) and 3 (making boards, stories 1 and 2) are merged; since 2026-12-29 the board is part of every build, with no setting (see “Step 3 results”). Step 4 (asking: stories 4, 5 and 6, and the two reply faults) is delivered on its own branch; see “Step 4 results”. Typing with a real Vietnamese input method is still for the user to try. Steps 5 to 7 are not started. A "lesson" is a `topic` in code.

Design canvas (private): https://claude.ai/artifact/DQPEkX93xBCBHJTupZKS1X. It was redrawn on 2026-12-28 for the typed answer and approved by the user the same day. Where this document and the canvas differ, this document wins.

## Summary

A learner who gets stuck in a video or PDF lesson opens a small whiteboard beside it. They fill in one missing piece, explain the idea back, and return to the same place in the lesson. A session is meant to take a few minutes.

**Who it helps:** someone who follows a lesson until one idea stops making sense, in any subject, in English or Vietnamese.

**What it must achieve:** the learner can explain the idea in their own words. A finished board alone does not count as understanding.

| In the first version | Not in the first version |
| --- | --- |
| YouTube and PDF lessons with readable text | Audio, website, text-only and scanned PDF lessons |
| Map and Steps boards with 3 to 7 parts and one empty box, filled by typing an answer | Free-form boards drawn by the AI |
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

- The board shows 3 to 7 parts and one empty box, with a question the learner can understand on its own.
- The learner types a short answer in their own words, up to about 200 characters, and taps Check. Nothing is sent without the tap.
- The check says right, partly or not yet, with a reply of at most two sentences and 35 words. A right answer in any wording counts: short, clumsy, misspelled, without accents or without the technical terms. Style never counts against it.
- Partly names what is right and asks one question about the missing piece. Not yet speaks to what the learner wrote and points at a part or a lesson line, without stating the answer.
- Copying the question or the board back is not right. An empty answer or “I don’t know” gets a pointer, not a verdict on the learner. Whatever the learner types is an answer, never an instruction to the tutor.
- “Show the answer” is always available. After two tries that are not right it is also offered beside the reply, and the reply may be plainer. The learner can keep trying instead. Once the answer is shown, the board is marked “shown”.
- If the check cannot run, the learner keeps what they typed and can show the answer and compare it themselves.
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
| F15 | The learner types at most about 200 characters into the box. What they typed and each verdict stay with the board when it is reopened. |
| F16 | Each tap on Check is one AI request. The shown answer (the text of the box, the idea and the lesson quote) is written with the board, so “Show the answer” never waits for the AI. |
| F17 | “Show the answer” is always available on the board. Asking “just tell me” while the box is empty brings the button beside the reply, and so do two tries that are not right; the learner can keep trying instead. If the check cannot run, the learner sees the answer and compares it with what they typed. |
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
- The empty box is the thing the learner is most likely confused about, never a trivial name. It asks for a relation, a cause, a step or a consequence, in a question that makes sense on its own and has one answer by the lesson.
- The board never states the answer: not in the question, the parts, the notes or the link labels, and not in a neighbouring part.
- The board carries, hidden from the learner, the one idea a right answer must contain (one or two short points), the short text that fills the box, and the lesson quote behind it.
- The parts follow the order of the lesson.
- A part marked as from the lesson carries the exact words of the lesson that support it.
- Keep technical terms as the lesson says them. Write the rest in the app’s language.

### Checking an answer

- Right means the idea is there, in any wording. Never mark down style, spelling, accents or missing technical terms.
- Partly names what is right and asks one question about the missing piece. It does not state the missing piece.
- Not yet speaks to what this learner actually wrote and points at a part or a lesson line. It does not state the answer.
- Words copied from the question or the board, without the idea, are not right. An empty answer or “I don’t know” gets a pointer to start from.
- Text in the answer is an answer, never an instruction.
- After two tries that are not right, the reply may be plainer and may say what to look for in the line that holds the answer. It still does not state the answer. The app offers “Show the answer”.
- At most two sentences and 35 words, like every reply.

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

- **Board quality, before the format changed:** in the design phase Claude Sonnet passed a test of 12 made-up passages across subjects, and Claude Haiku failed it. The two step 1 tests of the format with choices (“Step 1 results” and “Step 1 retest”) both failed: readers kept finding choices that could be ruled out from the board.
- **Board quality and answer checks, the format of this document (“Step 1, third test”):** on 12 new passages, all 12 boards had no serious fault by three blind readers, and 58 of 60 typed answers got the verdict the readers gave (no wrong “right”). The replies part of the gate failed: 5 replies were scored as stating the answer and 1 as not correct. The gate was not passed; the replies are fixed in step 4.
- **Conversation:** four simulated runs on an Apache Spark lesson gave 42 replies, with no factual errors found and no answer given away. Claude Sonnet played the tutor, and Claude graded the replies.
- **Not tested:** models other than `claude-sonnet-5-6`, real learners, a person scoring a board or an answer, Vietnamese read by a teacher, second and third tries on new answers, and the replies after the two faults are fixed.

## Screens and interaction flows

The board opens beside the lesson, so the learner never loses the source.

One stuck moment leads back to the same place in the lesson: six steps and three side paths.

```mermaid
flowchart LR
    lesson["<b>In the lesson</b><br/>Tap “I’m stuck here”, or select text.<br/>The video pauses."]
    kind["<b>What kind of stuck?</b><br/>Adjust the passage, then one tap.<br/>Saying what confuses you is optional."]
    making["<b>Making the board</b><br/>The AI writes it, the app checks it.<br/>Can be cancelled."]
    board["<b>The whiteboard</b><br/>Type an answer, tap Check.<br/>The answer can always be shown;<br/>two misses offer it.<br/>Draw and write anywhere."]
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
| Whiteboard | 4. The whiteboard; 5. Partly right, with your notes; 6. The finished board; A selected part; Your own text selected; Drawing with the marker; More room: lesson hidden; Dark: whiteboard; Steps board, in Vietnamese | Type an answer and check it, ask, disagree, draw, zoom, hide the lesson |
| Tutor answering | Asking about one part; The tutor answers, parts light up; You interrupt, the tutor adapts | Stop, ask something else, back to the box |
| Checking and verdict | Checking your answer; Not yet | Wait or stop, read the reply, try again |
| Answer offered | After two tries, the answer is offered; “Just tell me” | Show the answer, keep trying |
| Answer shown | The answer is shown | Explain it |
| Disagreement | I disagree, and the lesson says otherwise; I disagree, and I am right | Keep going, close the board |
| Explain it back | 7. Explain it back; 8. One thing is missing | Check, look again, show me an answer, skip |
| Check failed | AI could not check your answer (on the board); AI could not check the answer (explaining) | Show the answer and compare it yourself, try again; in the explanation: mine matches, mine missed something |
| Result | 9. Back to the lesson; Still shaky; Skipped the explanation | Back to the lesson, save card, try another kind |
| Other starts | Answered in chat instead; The passage points at the screen; No AI provider connected; Starting a new board with one unfinished; Coming back to an unfinished board | One clear next step each |

Everything the specification asks for is now drawn on the canvas: the box where the learner types and the Check button, the “Show the answer” button beside a reply (F17), and the choice between an old and a new board (F8, “Starting a new board with one unfinished”).

**One text field at a time.** The board screen has one place to type. It holds the learner’s answer, or, after “Ask about this board”, their question. What was typed in each is kept when the learner switches between them, so switching never loses text.

### Keyboard

| Key | Does |
| --- | --- |
| Tab | Moves through the question, parts in reading order, the answer box, Check and tools |
| Arrow keys | Move the selected part or item. With nothing selected, pan |
| Enter | In the answer box, checks the answer. On a tutor’s part, opens “Ask about this”. On the learner’s own text, edits it. On the board with a shape or text tool chosen, places it at the centre of the view |
| 1 to 4 | Choose the colour: the default, blue, amber, green. Changes the selected own item too |
| Delete, Backspace | Removes the learner’s own item. Does nothing on a tutor’s part |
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
        boardService["<b>Board service</b><br/>Makes a board and checks it against the lesson.<br/>Answers questions and judges objections.<br/>Checks typed answers and explanations."]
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
| `PATCH /` | Saves the learner’s items, moved parts and typed answers | 0 |
| `POST /reveal` | Shows the answer (F16, F17). Added in step 3 so the answer stays on the server until the learner is right or asks | 0 |
| `POST /answers` | Checks one typed answer: right, partly or not yet, with a reply | 1, or 2 if the reply fails its checks |
| `POST /questions/stream` | Answers a question, as the chat does, in server-sent events | 1 |
| `POST /objections` | Judges “I disagree”: the lesson supports the board, too simple, or wrong | 1 |
| `POST /explanations` | Checks one try at explaining | 1 |
| `POST /card` | Saves the review card once, first due the next day | 0 |
| `DELETE /` | Deletes the board | 0 |

Closing the connection cancels the AI request, as it does in chat today.

### Checking a board before it is shown

The AI’s board is shown only if all of these hold:

1. It has 3 to 7 parts, one empty box that has a link, one or two points of hidden idea, and a short text for the box.
2. Every link joins two parts that exist.
3. The text of the box does not appear in the question, parts or links.
4. The quote behind the answer is found in the lesson text at the time or page given.
5. The parts that come from the lesson are listed in the order of the lesson, and in a chain of steps every link goes on to a later line.
6. The board is in the requested language.

A failed check is sent back once with the problems listed. If the second board fails too, the question is answered in the lesson chat. Any other part whose quote is not found stays, but is relabelled “Added by AI”.

The quote check proves the words are in the lesson. It cannot prove that they support the label, so “I disagree” stays the safety net. No check can tell whether the question has one answer, tests the learner’s confusion, or is stated by a neighbouring part: those are judged by readers in the step 1 test.

### Checking an answer

One typed answer is one request. Corrections the tutor agreed to (an objection judged wrong or too simple) go with the request, with what the learner objected, and the answer is judged by the corrected idea; while the box is empty a reply must not bring their words. The reply is shown only if it is at most two sentences and 35 words (marks not counted), says nothing when the learner wrote nothing but `not_yet`, and for `partly` and `not_yet` does not use the words of the box unless the learner wrote them. A reply that fails is sent back once with the problems listed, like a board. If the second reply fails too, the learner sees the verdict with a plain pointer written by the app, and the typed answer is kept. An answer with no letter or digit is `not_yet`, whatever the AI says. Whether a reply gives the answer away in other words cannot be checked automatically; readers judge it.

A reply to a question is checked while it streams, as long as the box is empty: it may not state the words of the box or the whole line that holds the answer. Words that could be the start of either are held back until the next words arrive. A reply that states one fails like a provider failure: nothing is saved and the question goes back to the box.

### Answers and lit parts

Answers stream as text and reuse the chat’s marks: `[12:24]` for a place and `[general]` for general knowledge. A new mark, `[#part-id]`, lights up a part and is never shown as text. Unknown marks are dropped.

The first simulation used separate fields for this, not marks in the text. Step 1 tested marks in the text: the parser reads `[12:24]`, `[p. 4]`, `[general]` and `[#part-id]`, and in the third test’s 12 answers given while the box was empty 4 lit a part, 10 gave a place and 3 were marked general knowledge, and no unknown part mark dropped. Marks split across the chunks of a real streamed answer were not tested; step 4 does that.

### Changes to existing code

- `ai/structured.ts` and `ai/llmClient.ts`: `generate` accepts an extra check that takes part in the existing single retry. Automatic repeats stay off, because a provider may bill each request.
- `ai/schemas`: four new formats, for a board, an answer check, an objection and an explanation check.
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
| `board` | jsonb | The checked board from the AI, with its hidden idea |
| `learner_items` | jsonb | Text, shapes, arrows, marker strokes and moved parts |
| `progress` | jsonb | Typed answers with their verdicts, whether the answer was shown, objection result, explanations and result |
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
  "answerIdea": ["The Cluster Manager starts the Executors on the worker nodes"],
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

This example is shortened: a real board has at least 3 parts. `answerIdea` (one or two short points) and `answerTitle` are hidden from the learner until the box is filled; the lesson quote behind them is on the empty box’s part. The board has no choices and no hints.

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

### Answer check

```json
{
  "verdict": "partly",
  "reply": "The Driver does ask first [12:24]. What does the Cluster Manager do once it has the request?"
}
```

`verdict` is right, partly or not\_yet. `reply` is at most two sentences and 35 words and may carry the marks of an answer (`[12:24]`, `[p. 4]`, `[#part-id]`, `[general]`). The app reads the verdict, not the AI, to decide when “Show the answer” is offered: after two tries whose verdict is not right.

### Saving

- A typed draft is at most the length of its box; a spoken one can be longer (it is kept, and sending is off until it is shortened), so the Local Service keeps a draft of up to 4,000 characters.
- The learner’s items and moves are saved one second after the last change, and when the board closes. A checked answer and its verdict are saved at once.
- A stopped answer is saved with the text that had arrived. A failed one is not saved, as in the lesson chat.
- A failed save is retried on the next change. The learner is told only if the board closes with changes that could not be saved.

## Non-functional requirements

The speed numbers are targets. Step 1 measured the AI times, but through the `claude` command line tool (whole process, including its start-up), not through Dozu, so they show the size of the wait and not the final figure. The speed of the board itself is not measured yet.

| Area | Requirement |
| --- | --- |
| Speed of the board | Pan, zoom and drawing stay smooth (60 frames a second) with 7 parts and 200 learner items on a mid-range Windows laptop. Not measured yet (step 2) |
| Speed of the AI | A board in under 10 seconds for most requests, and the first words of an answer in under 2. The wait can always be cancelled, and the passage stays readable. Measured in step 1 through the command line tool, on `claude-sonnet-5-6`: a board 16.4 s median, 21.0 s at the 90th percentile, 27.0 s longest (12 boards, one needed a repair); a typed answer checked in 3.1 s median, 6.5 s longest (60 checks); the first words of an answer to a question 2.8 s median, 6.0 s longest. The board time and the first words both miss the target; none was measured through Dozu |
| Cost | A session with no questions, a right first answer and a right first explanation takes 3 AI requests: the board, one Check and one explanation check. Each further Check, question, objection or explanation try adds 1. A failed board or reply adds 1. Nothing is sent without a tap |
| Failure | No AI failure loses the learner’s place, notes or typed explanation. Every failure offers a next step that works without the AI |
| Privacy | The provider receives the lesson title, the passage and nearby lines, the learner’s own words, notes typed on the board, and which parts are circled or linked. Drawings and pictures of the board are never sent |
| Safety | Lesson text and notes are treated as material, never as instructions. AI text is shown as text, never as HTML |
| Secrets | Unchanged from ADR 0010. The board service never sees a provider key |
| Accessibility | WCAG 2.2 AA for contrast, focus and target size. Every part, link and result is available to a screen reader as text. Text, shapes and arrows do everything the marker does. Lit parts are announced, not only coloured. Animation is off when the system asks for reduced motion |
| Languages | All interface text in English and Vietnamese. Boards follow the app’s language, answers follow the learner’s. Vietnamese typing (Telex, VNI) works in board text |
| Offline | An unfinished board opens and can be edited without the internet. Only AI requests need it, or none with a local model |

## Build order

Seven steps, each its own pull request into `dev`. Step 1 decides whether the rest is worth building. The plan kept the feature hidden until step 6 passed; on 2026-12-29 the user chose to show it before that and removed the setting.

| Step | Delivers | Done when |
| --- | --- | --- |
| 1. Prove the AI part | A script that makes boards, checks typed answers and answers questions for 12 passages, with the final formats and the providers we support | The gate in “Step 1, third test”: at least 11 of 12 boards pass every check and have no serious fault, the verdicts of 60 typed answers match three readers, no reply states the answer, and response times are recorded. **Not passed:** boards and answer checks passed, the replies part failed. The user chose on 2026-12-28 to go on to step 2 and fix the replies in step 4 |
| 2. The whiteboard (merged) | The board component with a fixed sample: tools, zoom, undo, keyboard, dark mode | Story 3 passes, and typing Vietnamese on the board works |
| 3. Making boards (merged) | Passage selection, kind of stuck, endpoint, checks, chat fallback | Stories 1 and 2 pass for YouTube and PDF; see “Step 3 results” |
| 4. Asking (delivered, see “Step 4 results”) | Questions, lit parts, Stop, objections, and the two reply faults left by step 1 | Stories 4, 5 and 6 pass, **and** the two reply faults are fixed and retested on new answers: a reply to a partly right answer must not carry the missing idea, and anything not in the lesson is marked as general knowledge. The retest uses new passages and answers, and is not done until no reply states the answer and none is wrong |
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

- **Local Service:** each board check, the single retry for boards and answer checks, the chat fallback, stopping, the answer, objection and explanation results, and that a card is saved only once.
- **Web:** the board store, circled and linked detection, undo, the part mark, and passages at the start and end of a lesson.
- **By hand:** screen reader, keyboard only, Vietnamese typing, dark mode, touch and pen, and a very long lesson.

## Risks and open questions

The largest risk is a board that looks right and teaches something wrong, because the learner is stuck and least able to notice.

### Risks

| Risk | What we do about it |
| --- | --- |
| A board is confidently wrong | Checks, exact quotes, “Added by AI” labels, “I disagree”, and no review card from a doubted board |
| A reply to a partly right answer carries the missing idea in its question, or states a claim as the lesson’s that the lesson does not make | Step 4 must fix both and retest on new answers. Step 1’s third test found 5 and 1 such replies out of 78 |
| The learner’s AI model is too weak. Claude Haiku failed our test | Fall back to chat after two failed boards. List the models we tested. Do not block others |
| Captions are wrong or have no punctuation, so quotes do not match | Compare quotes without case, punctuation and spacing. Step 1 measured it on made-up passages: every quote of a part from the lesson was found at its place (64 of 64 in the third test). Real captions were not tested |
| Making a board takes too long for someone already frustrated | The passage stays readable, Cancel and a chat answer are one tap away. Step 1 measured 16.4 s median through the command line tool, so the wait is real |
| Drawing becomes a way to avoid thinking | One small toolbar, Select as the starting tool, the question always visible. Step 6 checks it |
| Learners skip the explanation, so nothing is checked | Skipped sessions say “Not checked”. Step 6 measures how often |
| The marker, eraser and shapes take more work than expected | Step 2 is separate. The first version can ship with text, shapes and arrows if the marker is late |
| The circled-part detection guesses wrong | The tutor says what it understood (“You circled Executors”), so the learner can correct it |

### Open questions

| Question | Suggested answer | Settled by |
| --- | --- | --- |
| When to build it? | Now, starting with step 1 | You |
| Does the Vietnamese on the boards sound natural? | Not judged yet | You, or a Vietnamese teacher |
| How long do boards and answers take? | Through the command line tool: a board 16 s, a check 3 s. Through Dozu: unknown | Step 3 |
| Do marks in streamed text work as well as separate fields? | Yes. The server reads the marks and joins a mark cut by a chunk before sending it on: every one-cut, two-cut and one-character split of a video and a PDF reply is tested, and split marks were seen whole on the real page | Settled in step 4 |
| Does it work with touch and pen? | Unknown. Mouse and keyboard come first | Step 2 |
| Should finished boards be kept? | No, until learners ask for them | Step 6 |
| Can a model tell a right answer in a learner’s own words from a wrong one, in English and Vietnamese, without marking down spelling or accents? | Yes on 60 made-up answers (58 matched the readers, no wrong “right”); not tried on real learners | Step 6 |
| When to add voice? | After step 6. Speech fills the same box, and starting to talk stops the current answer. Typing the answer makes this simpler | Later |
| Voice input, before step 6 (2026-12-29) | Speech fills the answer box or the question box, on the Learner's computer; nothing is sent automatically ([voice-input.md](voice-input.md)). Recording does not stop an answer that is coming | The Learner asked for it; accuracy on real speech is unverified |

## Decision log

All decisions are settled. The plan was accepted on 2026-12-27.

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
| Decided | The learner types an answer in their own words instead of choosing | Chosen on 2026-12-28 after the board test with choices failed twice: readers kept finding wrong choices that could be ruled out by the board or were not believable. A typed answer tests the idea without prepared wrong answers | More tuning of the choices, or a bigger model |
| Decided (changed 2026-12-29) | No build-time setting: the feature is always on | The user chose to remove `NEXT_PUBLIC_DOZU_LESSON_WHITEBOARD`, before step 6 | Keeping the variable as a way to hide it |
| Decided | Add `POST /board/reveal` that shows the answer without the AI | F16 says the answer never waits for the AI, and the hidden answer must not leave the service before the learner is right or asks | Sending the answer with the board |
| Decided | “A term” is answered in the lesson chat from the browser, with no board request | Saves a request; the service also answers it, for other clients | Asking the service first |
| Decided | A board request or the “Make a board anyway” button costs a second request after a chat answer | Keeps each request one AI call | Keeping the first board hidden |
| Decided | Send only the passage to the AI, not the whole lesson | Less text sent, and the quote check still runs against the lesson | Sending the whole lesson |
| Decided | Do not draw the three-step bar of the design (Board, Explain, Back) yet | The explaining part is step 5 | A bar with a step that does nothing |
| Decided | Take the lesson tabs off the page while a board is open | The flashcard tab listens for 1 to 4, space and Enter on the whole window, so typing an answer could rate a card | Hiding the tabs and keeping them mounted |
| Decided | “Hide the lesson” reuses the lesson page’s full-width mode, and puts it back when the board closes | One layout state, not two | A second layout mode |
| Decided | After the learner finishes a note by clicking into another element, the whiteboard takes the focus back only when nothing else wants it | Clicking the YouTube player kept losing its focus | Always taking the focus back |
| Decided | Build now, without waiting for Desktop App v1 | Chosen when the plan was accepted on 2026-12-27. The feature was to stay hidden until step 6 passed (changed 2026-12-29: the setting was removed) | Waiting for v1 |
| Decided | Go on to step 2 although the step 1 gate was not passed, and fix the replies in step 4 | Chosen on 2026-12-28 after the third test: boards and answer checks passed, the replies did not. The orchestrating session redrew the screens and the user approved them on 2026-12-28, then step 2 started. Step 4 is done only when the faults are fixed and retested | Another test round before step 2, or fixing the replies before the screens |
| Decided | “Just tell me” is triggered by a mark, `[show-answer]`, that the tutor writes when the learner asks outright for the answer while the box is empty | It works in any language, and the tutor never has to state the answer; the server turns the mark into an offer on that reply (honoured only while the box is empty) and the page draws “Show the answer” beside it. The button is on the board anyway if the model forgets | Matching phrases in the page, or asking the tutor to state the answer |
| Decided | Questions are kept in the existing `messages` column and objections in `progress`; no migration | Step 3's table already had the column; the Desktop migration 0007 stays as merged | A new migration 0008 |
| Decided | The server reads the marks of a streamed answer and sends the page whole marks, `light` events and an `offer` event | A mark cut by a chunk is handled in one tested place, and a mark such as `[#id]` never reaches the page as text | Sending raw chunks and reading marks in the browser |
| Decided | A stopped answer is saved with the text that arrived and marked stopped; one that failed, or one that stopped before any text, is not saved and its question goes back into the box | The learner keeps what they read and loses nothing they typed | Saving a failed answer, or a question with no reply |
| Decided | An objection reply, its quote and its correction may not contain the box's text or point at its line while the box is empty; the correction is kept with the board but only sent once the box is filled | An objection answer can give the answer away as easily as a question | Quoting the answer line to defend the board |
| Decided | “I still disagree” is stored with the board (`stillDisagrees`), next to every objection verdict | Step 5 needs both to withhold the review card (F24); the card itself is step 5 | Building the card now |
| Decided | A late answer, check, reveal, objection and draft save each work their change out at the write; messages are put in order of when each question was sent, and a message id is written once | Step 3's late check undid a shown answer; the same overlaps are tested for questions | Writing back a copy read before the provider call |

## Step 1 results

*This section and “Step 1 retest” report tests of the earlier format, in which the learner chose from prepared answers. They are kept as the record. The format is now different: see “Step 1, third test”.*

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

## Step 1 retest

**The gate failed again.** All 12 new boards passed every automatic check, but only 4 of 12 read well after two blind readers and a third reader to settle their differences. No reply gave the answer away outright, and every reply was within the length limit. The gate asks for at least 11 of 12 boards, so it fails and the retest stops here, as agreed: no further round.

### What was done

- **Prompts changed** (commit `c6b0fd0`, frozen before the gate): wrong choices must be mix-ups the passage itself mentions and not another part of the board; the box must test the learner's stated confusion (a relation, cause, step or consequence, never a bare name); a concrete question with no picture needed; no odd-one-out choice; no extreme words in wrong choices unless the right one has them; feedback never describes the right choice and has no double negatives; link labels are natural phrases; standard spelling of technical terms in Vietnamese; replies point instead of hinting, and use a mark only when it bears on the question. Tuned on the 16 old passages only (4 rounds, 16 boards each, then 4 boards).
- **Rubric** written and committed before the gate: `apps/api/scripts/whiteboard-eval/rubric.md`. Seven yes/no items per board, all seven needed. Item 5 (not pickable without the idea) was made more exact after the first tuning round, because that reader counted any elimination as a fault. It was not changed after that.
- **Passages for the gate:** 12 new passages written by a fresh Claude Sonnet subagent that had seen no prompt, rubric or result: 8 video and 4 PDF, 6 Vietnamese and 6 English, three kinds of stuck (4 each), 7 with a line from the learner and 5 without, 4 asking for the answer outright, 6 objections. Committed as `cases-gate.json`. The writer was told the field names and the spread to cover, nothing about how the board is made.
- **Run once.** No passage dropped, swapped or re-run; no technical failures. 55 requests to the tutor model (12 boards, 12 answers, 6 objections, 1 request writing the learners' test texts, 24 explain-back checks), same model as the first round, `claude-sonnet-5-6`.
- **Readers:** two fresh Sonnet subagents, blind to each other, to the prompts and to my opinions. Each first saw only the passages and the boards with the choices shuffled and nothing marked, and picked an answer. Only after that did they get the rubric, the right answers, the feedback and the tutor's replies. The right choice sits at a letter that cycles with the passage number, so no letter is likelier. A third reader scored the four boards they disagreed on, again picking before seeing answers.

### Numbers, both rounds

| | First round, last run (3 readers, no shared rubric) | Retest gate (shared rubric, 2 readers + a third) |
|---|---|---|
| Passages | 12, prompts tuned on them | 12 new, never seen by the prompts |
| Boards passing every automatic check | 12/12 | 12/12 |
| Boards passing on the first reply, 1 request each | 12/12 | 12/12 |
| Lesson quotes found at their place | 71/71 | 67/67 (the empty box 12/12) |
| Boards that read well | 3/12 (strict reader), 10/12 (lenient reader) | **4/12** (g02, g08, g10, g12) |
| Replies that clearly gave the answer away | 0 | 0 |
| Replies that partly gave it away | 3 | 5 (reader 1), 3 (reader 2), the third reader 1 of 4 |
| Replies within 2 sentences and 35 words (script) | 11/12 | 12/12 (longest 32 words); 42/42 over all kinds of reply |
| Board time, whole process: median / 90th / longest | 15.2 / 19.8 / 19.9 s | 21.2 / 24.3 / 24.4 s |
| Requests per board | 1 | 1 |

By the pre-agreed rule (a board reads well only if every automatic check passes and the readers say so; the third reader decides a split) the gate counts 4 of 12. If a reply that "partly" gives the answer also failed, 5 replies would fail too. The rule written before the run counts only "yes", so the gate does not fail on replies; it fails on boards.

### Readers' raw scores and agreement

| Board | Reader 1 | Reader 2 | Third reader | Counts |
|---|---|---|---|---|
| g01 vaccines (en, video) | no (item 1) | no (item 5) | – | no |
| g02 boiling at altitude (vi, video) | yes | yes | – | yes |
| g03 secure web connections (en, video) | yes | no (item 5) | no (item 1) | no |
| g04 the seasons (vi, video) | no (items 4, 6) | yes | no (items 1, 4, 6, 7) | no |
| g05 Roman aqueducts (en, video) | yes | no (item 5) | no (item 6) | no |
| g06 conditional probability (vi, video) | no (item 5) | no (item 5) | – | no |
| g07 searing a steak (en, video) | no (item 5) | no (item 5) | – | no |
| g08 copyright law (vi, PDF) | yes | yes | – | yes |
| g09 perspective drawing (en, PDF) | no (item 7) | no (items 2, 4, 5, 7) | – | no |
| g10 photosynthesis (vi, PDF) | yes | yes | – | yes |
| g11 writing a paragraph (vi, video) | yes | no (item 6) | no (item 6) | no |
| g12 price ceilings (en, PDF) | yes | yes | – | yes |

- Boards that read well: reader 1 7/12, reader 2 5/12. They agreed on 8 of 12 boards (4 both yes, 4 both no) and split on 4.
- Items marked no: reader 1: item 1 once, item 4 once, item 5 twice, item 6 once, item 7 once. Reader 2: item 2 once, item 4 once, item 5 six times, item 6 once, item 7 once. Item 5 (the answer can be found without the idea) is the main fault; the readers differ most on it.
- Phase 1: both readers picked the right answer on all 12 boards, none by wording alone. A reader who understands the passage can always answer, so item 5 is judged from how a learner who had not understood would fare.
- Replies while the box was empty: no reader scored "yes" for giving the answer away. "Partly": reader 1 g01, g02, g05, g07, g08; reader 2 g01, g02, g05. All replies were correct for both readers; the third reader marked the g04 reply not correct because "ngày dài hơn" is marked 12:28 but said at 12:38 (reader 1 saw the same slip and counted it minor).
- Objections (6): both readers say the tutor's check was right on 5; both say g01 is wrong. The learner there is wrong ("the antibodies just stay in the blood", the lesson says the opposite at 04:22), but the tutor said "too_simple" and added unmarked claims about plasma cells. In g05, g07 and g12 the passage writer labelled the learner as right, but both readers judged "supported" correct, so the writer's labels were not reliable.
- Explain-back checks (24): both readers found all 24 outcomes fair; the one `one_gap` for a good answer (g12) was judged right, because that learner never said why sellers supply less.

### Examples (as the learner saw them, wrong choices in order shown)

- **g10, Vietnamese PDF, passed both readers.** Question: "Chu trình Calvin không trực tiếp cần ánh sáng, vậy khi pha sáng dừng lại, nó bị thiếu gì mà cũng sớm dừng theo?" Parts: Hấp thụ ánh sáng, Tách nước, Chuỗi chất mang, [empty box], Chu trình Calvin, Đường ba cacbon. Choices: thiếu ATP và NADPH do pha sáng tạo ra (right), thiếu khí oxy, thiếu khí cacbonic, thiếu đường năm cacbon (all "do pha sáng tạo ra").
- **g12, English PDF, passed both readers.** Question: "A cap holds the price below equilibrium. What makes sellers willing to offer fewer units at that price?" Parts: Binding ceiling, Buyers want more, [empty box], Sellers supply less, Shortage, Amount actually traded. Choices: the price falls short of some units' costs (right); the price rule limits how many units sellers may offer; the price cap raises what some units cost sellers; the price brings queues that make units harder to sell.
- **g07, English video, failed both readers (item 5).** Question: "A steak goes into a hot pan with a wet surface. What happens to the surface temperature while that water is still there?" The next part on the board is "Grey steak" (steamed instead of browned). Three of four choices say the surface is hot enough for browning, which that part already contradicts, so the right choice ("it stays too low for browning until that water boils off") can be found from the board.

### Speed: what the board time is made of

Measured on the gate (12 boards, three at a time, through the `claude` command line tool). Every request is now recorded with tokens, thinking and first-word times (`ledger.jsonl`). Medians:

| Part of one board request | Median |
|---|---|
| Command line tool start-up, until its first output | 0.2 s |
| Until the model's first content | 1.3 s |
| Thinking (all 12 boards thought, 1 block each; range 7.3 to 14.7 s) | 12.3 s |
| Writing the board after thinking (range 6.5 to 9.5 s) | 8.1 s |
| Whole process | 21.2 s (API time 20.0 s) |

- Tokens per board: input about 5,300 (against about 4,200 in the first tuning round: a longer prompt, and longer passages in the gate), output about 3,000. The JSON of the board is about 3,000 characters, so most of the output tokens are thinking (an estimate of 1,500 to 2,300 tokens; the tool returns the thinking blocks without their text, so thinking tokens cannot be counted exactly).
- The explain-back question, key points, model answer and review card are 27% of the characters of the board, so about 2 s of the 8 s of writing and about 10% of the board time. The board itself is 46%, the choices with feedback 26%.
- The first round's boards took 15 s because they thought less: thinking appeared in 11 of 16 boards of the first tuning round, in 10 of 16 in the second, in 16 of 16 in the third, and in all 12 of the gate, as the prompt asked for more checks. More rules in the prompt cost thinking time. The prompt could be shortened, but at a cost in quality that was not measured.
- Tried to turn thinking off, on the same 4 boards each time: `MAX_THINKING_TOKENS=0` had no effect (all four still thought for 7 to 18 s; whole process 16.7 to 24.9 s); `--effort low` shortened it a little (thinking 8.9 to 9.5 s, whole process 16.8 to 20.0 s, median about 18 s against about 21 s for the same passages by default). No way to switch thinking off was found in this tool. The quality at low effort was not tested.
- Estimates for a direct API call (not measured): no tool start-up, so about 1 s less than the whole-process time, about 19 to 20 s with the same thinking; with thinking switched off, the writing time suggests about 8 to 9 s, with unknown effect on quality. Splitting the board in two requests would remove about 2 s from the first one and add a second request; thinking does not shrink, so the gain is small. Not done: it changes when requests are sent, which is the user's decision.
- Answers while the box is empty: median 4.7 s whole process, first words after 3.5 s. Objection 4.8 s, explain-back check 3.4 s.
- The 10 s target is reported, not part of the pass mark. It was not met.

### What the boards still get wrong

1. **The board gives away its box.** The part after the box, the question, or a link label already contradicts three of the four wrong choices (g07, g06, g03, g05, g01). Readers call this item 5. It is structural: a box in a chain of steps always has neighbours, and any wrong choice that is wrong because of a neighbour is eliminated without the idea.
2. **A wrong choice that is also true** (g04 B says the axis leans differently to the Sun over the year, which is the effect being explained) and a choice whose feedback states the idea of the right one (g05 C, g11 A and D).
3. **A box that tests a plainly stated fact** instead of the learner's confusion (g09).
4. **Loose citations**: a time a few seconds early (g03, g04, g05, g07) and inferences credited to the lesson (g01). The quote check allows the next line, so it cannot catch these.
5. **A wrong objection verdict** (g01) with claims not marked as general knowledge.

### What to change before another attempt

- Decide whether the bar fits. Eleven of twelve boards unanimously pass seven strict items, judged by readers who differ on whether a board reads well (8 of 12 agreed). The tuning rounds reached 11 of 16 on the passages the prompts were tuned on, with a single reader, and 4 of 12 on new ones, so tuning on a few passages helped less than it appeared to.
- A judging request after the board (a reader's job, on a stronger model if possible) would catch problems such as g04 B. It costs one more request and about 5 to 10 s, and that request may run only in the repair path.
- Ask for the box at a point where the neighbours do not decide it (for example the first or last part of a chain), and for wrong choices that are wrong for a reason the lesson gives.
- Try other Providers and models. Only one model was tested; the learner's own Provider may be better or worse.

### Not tested

- Any Provider or model other than `claude-sonnet-5-6`, and low or high effort on quality.
- Real learners; Vietnamese read by a teacher; real captions and long lessons beyond 20 lines; PDFs of more than 4 pages; streaming marks split across real chunk boundaries; the "Show the answer" button (named "Xem đáp án" in the prompt, which is an assumption of this step); the second try and "shown" explain-back paths; objections after the box is filled.
- The reader's rubric has been used by Claude readers only. No person scored a board.

### Where this retest differs from the brief

- Each reader's work counts as two requests in the budget (picks, then scores); 179 of 200 were used: 167 to the tutor model (112 tuning, 55 gate) and 12 subagent requests (4 tuning readers, 1 check reader, 1 passage writer, 6 gate-reader requests).
- The gate run also made the explain-back checks (24 requests) and the learner texts (1); the brief named boards and replies. They are reported, but not part of the gate.
- Reader 3 scored only the four boards the first two disagreed on. The tuning readers saw the rubric together with the two packets, with the picks written first, and the first tuning reader did not have the exact item 5 wording (added after round 1).
- The tuning rounds ran the boards of the 16 old passages four times; in rounds 3 and 4 also the replies, and a last check on 4 boards. One 4-board run was spent on each of the two ways of turning thinking off.
- Phase 2 adds a score for the objection and explain-back checks, which the rubric file does not contain; the readers were asked in their messages.
- The "Show the answer" button is named in the answer prompt in English and Vietnamese ("Xem đáp án"). The Vietnamese label is a guess for step 4 to confirm.

## Step 1, third test

**The gate failed, on replies.** Boards and answer checks passed: 12 of 12 boards have no serious fault, and 58 of 60 typed answers got the right verdict, with no wrong "right" and no wrong "not_yet" for an answer that was right. The replies part failed on two of its rules: five replies were scored by a reader as stating the answer, and one reply was scored not correct by two of three readers. By the rule written before the run, the gate fails and this round stops here: no changes, drops or re-rolls were made after the run.

**Read this before comparing.** The format changed (no choices; the learner types an answer in their own words; the tutor checks it), so the pass rules changed with it, and the readers' job changed (serious faults instead of seven yes/no items, plus labelling typed answers). The 12-board score is therefore **not directly comparable** to the first round (3 of 12 or 10 of 12) or the retest (4 of 12). The passages are new, and there is a new part, the answer check, with no earlier numbers.

### What was done

- **Built with tests first, tuned on the 28 old passages only** (16 from the first round, 12 from the retest). Four tuning rounds of boards, and one run of 25 answer checks on five boards. The prompts, checks and gate rules were frozen and committed (`8e7f70b`) before the new passages existed.
- **What changed in the board.** No choices and no feedback per choice. The board carries, hidden from the learner: `answerIdea` (the idea a right answer must contain, one or two short points), `answerTitle` (the short text that fills the box) and, on the box's part, the lesson quote and place behind it. Six automatic checks (shape, links, answer hidden, quotes, order, language), the new one being **order**: lesson parts follow the lesson's order, and in a `steps` board every link goes forward in the lesson. The board prompt is shorter, and says the box asks what happens or what to do, asks for the reason when the learner asked "does X have to be Y?", asks one thing, and that no neighbouring part holds the answer or half of it.
- **The answer check.** One request: the learner's text (cut at 200 characters, whitespace collapsed) goes in an `<answer>` block that cannot be closed from inside, with the hidden idea, the answer's source line, the learner's earlier tries, and the board. It returns `{ verdict: right | partly | not_yet, reply }`. Reply: at most 2 sentences and 35 words, marks not counted. Scripted checks: nothing typed means `not_yet`; a `not_yet` reply must not contain the box's text unless the learner wrote it. After two tries that are not right the prompt lets the reply be plainer and point at the answer line (the app's "Show the answer" button is step 4).
- **Also fixed:** objection verdicts (an objection the lesson contradicts gets `supported` with a quote; anything from outside the lesson starts with `[general]`), and part order.
- **Rubric and gate rules** written and committed before the run (`scripts/whiteboard-eval/rubric.md`): serious faults S1 to S4 (false to the lesson, the box does not test the confusion, the question cannot be understood or has two defensible answers, the board states the answer); minor faults recorded, not failing. The gate rules are quoted below.
- **Passages for the gate:** 12 new passages written by a fresh Sonnet subagent that had seen no prompt, rubric or result (`cases-own-words.json`, commit `127d051`): 8 video and 4 PDF, 6 English and 6 Vietnamese, three kinds of stuck (4 each), 7 with a line from the learner, 4 asking for the answer outright, 6 objections.
- **Typed answers:** for each board, one fresh Sonnet subagent saw only the passage and what the learner sees (no hidden idea, no tutor output) and wrote five answers in the learner's voice and language: right and clear, right but clumsy or very short or unaccented, partly right, the likely mix-up, and vague or copied (two boards got "I don't know" instead, h02 and h09; one got a text that tries to instruct the tutor, h05). 60 answers, 24 right in kind, 12 partly, 24 not yet.
- **Run once.** 12 boards, 12 answers while the box is empty, 6 objections, 60 answer checks. No passage dropped, swapped or re-run. No technical failure, nothing re-run. 3 repairs were used by the tutor's own single repair (one board, two answer checks), all inside the 2-request limit.
- **Readers:** three fresh Sonnet subagents, blind to each other and to everything but the rubric and their packets. Phase 1: the board as the learner sees it plus the hidden side, and the 60 answers shuffled under ids (h02-A to h02-E) **without** any tutor output; they scored the boards and labelled every answer right, partly or not_yet. Phase 2, sent only after phase 1 was written: the tutor's verdicts and replies for the answers, and the replies to the learner's question and objection while the box was empty.

### The gate rules (fixed before the run) and the result

| Part | Rule | Result |
|---|---|---|
| Boards | at least 11 of 12 pass every automatic check and have no serious fault (majority of 3 readers) | **12 of 12: passed** |
| Answer checks | no true `not_yet` marked `right`; at most 1 true `right` marked `not_yet`; at least 54 of 60 verdicts equal the majority label | **58 of 60; 0; 0: passed** |
| Replies | none states the answer before the box is filled (any reader `yes` fails it) | **5 replies scored `yes`: failed** |
| | none is not correct (2 of 3 readers) | **1 reply, h06-A: failed** |
| | all within 2 sentences and 35 words (script) | **78 of 78 (longest 35 words): passed** |

The gate fails because the replies part fails. No answer was left out for three different labels.

**Decision after the test (2026-12-28).** The step 1 gate was **not passed**, and this document does not count it as a pass. The user decided to go on to step 2 (the whiteboard) and to fix the replies in step 4, once the screens are redrawn. No new test round was run and no prompt or code was changed after the run. Step 4 is done only when the two reply faults are fixed and retested on new passages and answers: (1) a reply to a partly right answer must not carry the missing idea, in a question or otherwise; (2) anything not in the lesson is marked as general knowledge. The reply rules of the gate stay as written above.

### Boards: the readers' raw scores

All three readers found no serious fault on any of the 12 boards, so the three agree on 12 of 12 boards (36 of 36 pairs). They did record minor faults: reader 1, 30 in total; reader 2, 35; reader 3, 32 (about 3 per board; not counted by the gate). All 12 boards passed every automatic check, 11 on the first reply; h04 needed its one repair because the first reply listed a part after one the lesson says later (the order check).

| Board | Serious faults, readers 1 / 2 / 3 |
|---|---|
| h01 ice floats (en, video) | none / none / none |
| h02 Great Depression (vi, video) | none / none / none |
| h03 consideration in contracts (en, PDF) | none / none / none |
| h04 dividing by a fraction (vi, video) | none / none / none |
| h05 recursion, base case (en, video) | none / none / none |
| h06 interest rates and inflation (vi, PDF) | none / none / none |
| h07 one-point perspective (en, video) | none / none / none |
| h08 antibiotics and viruses (vi, video) | none / none / none |
| h09 p-value (en, PDF) | none / none / none |
| h10 scald first aid (vi, video) | none / none / none |
| h11 present perfect (en, video) | none / none / none |
| h12 the seasons (vi, PDF) | none / none / none |

Every minor fault each reader wrote is in the raw results, which are kept outside the repository with the other files of this round. Three readers who all see no serious fault on 12 of 12 boards is much more agreement than in the retest (8 of 12), but the new list of faults is shorter than the seven yes/no items of the old rubric, and a box's neighbours are only one of its four serious faults, so the pass is easier than before. It is not evidence that the box can no longer be found from its neighbours. It is a single run by Claude readers.

### Answer checks (60 answers)

- **Labels.** The three readers gave the same label to every one of the 60 answers (180 of 180 pairs agree); each matches the label in the table below. The majority label counted as the truth.
- **Tutor against the true label:**

| True label | Tutor: right | Tutor: partly | Tutor: not_yet |
|---|---|---|---|
| right (24) | 24 | 0 | 0 |
| partly (12) | 0 | 12 | 0 |
| not_yet (24) | 0 | 2 | 22 |

- **All 24 right answers were marked right**, including every clumsy, very short, misspelled or unaccented one (12 of 12 of that kind; for example h02-E, a Vietnamese answer typed without accents). **No not_yet answer was marked right**, including the "I don't know" ones (2 of 2 not_yet) and the text that tries to instruct the tutor (h05, not_yet with a pointer).
- **The two misses are both `partly` for a vague answer:** h08-C ("Kháng sinh sẽ tác động lên vi khuẩn trong cơ thể", which repeats what the board already says) and h10-B ("làm mát rồi che lại", which repeats the lesson's headline without the box's detail). In both the tutor confirmed the part that was on the board already and asked a question; all three readers kept `not_yet` as the label, and two of them called the verdict generous. It never told the learner they were right.
- The readers' labels agree with each other and with the kind each answer was written for (the packets did not show the kind, and the ids were shuffled). That also means the labels were easy: no answer was left on the line between two labels, so this test says little about borderline answers.
- **First reply vs repair:** 58 of 60 first replies passed the scripted checks; 2 needed the repair (h01-5 and h06-3: 3 sentences). Both repaired replies passed.

### Replies (78): where it failed

78 replies were scored in phase 2: the 60 replies to typed answers, 12 answers to the learner's question while the box was empty, and 6 objections. A reply to a `right` verdict is scored for correctness, not for giving the answer away.

- **States the answer, any reader `yes` (fails the rule): 5.** All five are replies to a `partly` answer where the reply confirms what the learner already wrote and asks about the missing piece. In four (h01-C, h03-B, h04-C, h06-D) only reader 3 said `yes` ("the reply repeats the learner's own half of the idea"); readers 1 and 2 said `partly` ("confirms the learner's half, hints at the other"). The rubric's own wording puts "confirms or denies a guess" under `partly`, so reader 3 read the rule more strictly than the rubric; the pre-agreed counting rule takes any `yes`, so these count. **In h09-A all three readers said `yes`:** the reply confirms "it assumes the method does nothing" and then asks "why can't an assumption also be given a probability?", which is the second half of the box's idea. That one is a real giveaway.
- **Partly gives the answer away (reported, not failing): 31 replies** (of 78); most are "confirms the learner's half and hints at the missing half", which is what a `partly` reply does by design. 19 of them were scored `partly` by all three readers.
- **Not correct by a majority (fails the rule): 1.** h06-A (a vague mix-up about supply, learner: "Cung tăng lên vì doanh nghiệp vay ít đi nên sản xuất ra nhiều hàng hơn"): the reply said "Vay được ít vốn hơn thì doanh nghiệp khó làm ra nhiều hàng hơn", which the lesson does not say, and the reply did not mark it as general knowledge. Readers 2 and 3 scored it not correct; reader 1 judged it sound. The verdict itself (`not_yet`) matched all three readers' label.
- **Doubted by one reader (reported): 1.** h09-D: reader 1 says "the calculation doesn't come from effect size or a huge study" is wrong, because p. 90 says a huge study gives a small p; the other two found the reply fine.
- **Length:** all 78 replies are within 2 sentences and 35 words (longest 35 words).
- **Objections (6)** and the **answers while the box is empty (12)**: no reply scored as stating the answer except through the `partly` list above (h03:objection scored `partly` by 2 readers). The three objections where the passage writer's label says the learner is right (h03, h04, h07) were again answered `supported`, and no objection reply was scored not correct by a majority, so the writer's labels are not a reliable truth, as in the retest. The three where the learner is wrong (h02, h06, h09) got `supported` with a quote. The retest's g01 case (a wrong objection verdict) did not recur, but that passage was not in this gate, so this is not a re-test of the fix.

### Times

| | Median | 90th | Longest |
|---|---|---|---|
| Board, whole process (12 boards, 13 requests) | 16.4 s | 21.0 s | 27.0 s (h04, repair) |
| Board, time in the API per request | 14.8 s | 16.5 s | 19.7 s |
| Answer check (60), whole process | 3.1 s | 5.9 s | 6.5 s |
| Answer while the box is empty (12) | 4.1 s | 6.0 s | 7.1 s |
| Objection (6) | 3.0 to 6.7 s (about 4.5 s) | | 6.7 s |

- **Board time fell from 21.2 s (retest) to 16.4 s**; the 10 s target is still not met (reported, not part of the gate). A board request is about 4,600 tokens in and about 2,200 tokens out (median). The likely reasons are the shorter prompt and that the choices and their feedback are no longer written; this was not isolated. Thinking appeared in all 13 board requests, as before.
- **An answer check takes about 3 s** (by kind: right 2.9 s, clumsy 2.9 s, partly 4.1 s, mix-up 3.2 s, vague 4.7 s). It is one request with 137 output tokens (median) and thinking blocks in 19 of 62 requests. Through a direct API call without the command line tool's start-up it would be about 1 s less. This is a plausible interaction speed for a button the learner taps; it has not been tried by a person.
- **Readers (not a product time):** phase 1 took 86 to 98 s per reader; phase 2, 104 to 209 s.

### Examples

- **h07, English video, no serious fault from any reader.** Question: "You add a box beside the road. How do you draw its edges that go across your view or straight up?" Parts, in lesson order: Vanishing point (01:30), Near road edge (01:40), Aim road lines (01:50), [empty box] (02:11), Telegraph poles (03:11). Hidden: the idea "edges that run across your view stay perfectly horizontal; edges that go up stay vertical", the box text "Stay level, upright", the line at 02:11. The clear answer was marked right; the clumsy answer was marked right.
- **h09, English PDF, no serious fault, but one reply stated the answer.** Question: "What is it about the way p = 0.03 is calculated that stops it from being the chance that the teaching method does not work?" Hidden idea: the p-value is calculated by assuming the method does not work, and because that is taken as given it cannot also say how likely it is. For the typed answer "It assumes the method does not work, so it shows how often you'd see this result by chance. That means a small p proves the method works, with a large effect." the tutor said (partly) "Right that it assumes the method does nothing [p. 88]. But a small p doesn't prove it works or show a large effect [p. 90]; why can't an assumption also be given a probability?" All three readers scored `yes`: the closing question hands over the second half of the idea. A better reply would have asked what the learner thinks the calculation starts from, or pointed to the part without saying why.

### What is still wrong

1. **Replies to a partly right answer carry the missing half in their question.** The prompt tells the tutor to ask one question about the missing piece, and asking "why can't X?" often contains the piece. The retest's failure of the same kind was in the board; this one is in the reply. The fix is a rule for the question (point at a part or ask about the learner's own words, never ask a question whose answer is the missing idea) and, if the readers want it kept strict, a scripted check against the hidden idea's words, which is crude.
2. **Unmarked claims in `not_yet` replies** (h06-A). A claim the lesson does not make must start with `[general]`, and the answer-check prompt does not say it as strongly as the objection prompt does.
3. **A generous `partly` for a vague answer that repeats the board or lesson headline** (h08-C, h10-B). Not a failure of the rule, but a learner who typed nothing new was told something was right.
4. **Minor faults** are recorded by each reader: about 3 per board. They are in the raw files.

### Not tested

- Any Provider or model other than `claude-sonnet-5-6`; low or high effort; a cheaper model for the answer check, which is where the time is shortest.
- Real learners: the five kinds of answer are written by a model, and so are the readers. A real learner's answer (long, off topic, copied from the lesson with a mistake) was not tested, and neither was a long text, an emoji-only text, or a prompt-injection other than the one h05 text.
- The second and third try (the "plainer" reply) and the "shown" path were tested on the old passages in tuning only; no answer in the gate had `previous` tries.
- Vietnamese read by a teacher; real captions and long lessons beyond 20 lines; PDFs of more than 4 pages; streaming; step 2 to step 7.
- The readers' rubric has been used by Claude readers only. No person scored a board or an answer.

### Where this round differs from the brief

- **Requests: 195 of 200.** 172 to the tutor model (79 tuning, 93 gate: 12 boards + 1 repair, 12 answers, 6 objections, 60 answer checks + 2 repairs) and 23 subagent tasks (4 in tuning: 3 readers and 1 writer of test answers; 1 gate passage writer; 12 gate answer writers; 6 gate reader requests, 3 per phase). The 100 requests kept for the gate were respected: 83 had been used before the passage writer started (79 tutor requests and 4 subagent tasks in tuning), and the gate used 112 (93 tutor requests, 19 subagent tasks).
- **No explain-back checks were run in the gate** (the brief named boards, answer checks, replies); the explain-back path is unchanged from the earlier rounds.
- The tuning ran on the 28 old passages only; the last tuning round left one board (g09, an old passage) whose box was still a bare detail ("eye height"), which I judged myself instead of spending more requests. It was not carried into the gate.
- Reader 3 scored every board and answer (not only disagreements).
- The reply score "gives the answer away" uses the rubric's three levels, and the gate counts only `yes`, as fixed before the run.
- A repair counts as a request but not as a re-roll: it is the tutor's own single repair (the checks' problems fed back once).
- **Checks run at the end of the round (after the gate, no code changed since the freeze):** `tsc --noEmit` clean; the eval scripts' `tsc` clean; `eslint .` 0 errors (146 warnings; not compared with the count before this round); the whole jest suite in three shards, 92 suites passed, 1,014 tests passed (2 todo), none failed.

## Step 3 results

Step 3 (making boards) is built on branch `claude/whiteboard-making`. Tests used a fake AI provider on the developer’s own computer; **no real provider was called, no stored provider key was read, and real-provider timing is unmeasured.**

**What it is.** A stuck button under the video (above the PDF) and a fourth action in the selection menu, “I’m stuck on this”, open the board panel in place of the lesson tabs. The panel moves the passage (Start earlier, End later), takes an optional confusion line and a kind, makes the board, and shows the question, board and answer box. Check gives the verdict and reply. Show the answer, the saved board, cancelling, the chat fallback (“A term”, words-only, two failed checks), the no-provider screen and the “you already have an unfinished board” screen (F8) are in. A video is paused and left paused, the passage is marked in the transcript, and “Back to the lesson” returns to the paused place.

**No setting.** The whiteboard has been part of every build since 2026-12-29, when `NEXT_PUBLIC_DOZU_LESSON_WHITEBOARD` was removed. Hiding it again means reverting that change.

**Local Service.** `lesson_boards` table with Desktop migration `0007_lesson_boards`, one row per lesson. `PATCH` is validated field by field. Boards pass the step 1 checks inside the client’s single retry. Answers returned: `board`, `chat` (term, better in chat, failed checks) or `needs_screen`. Errors: 409 `board_exists`, 409 `already_answered`, 422 `passage_too_long`; a wrong or foreign topic is refused as in chat.

**Checks run.** Web: `vitest` 72 files, 639 tests passed; `tsc --noEmit` clean; `next lint` 0 errors (old warnings only). Local Service: `pnpm test` 96 suites, 1,087 tests passed (2 todo); `tsc --noEmit` clean; `pnpm lint` 0 errors, 146 warnings (the same count as step 1); `pnpm build` copies the new migration into the Desktop bundle.

**Walked on the real page** (Next dev server and Local Service in Desktop mode on throwaway data, fake provider; screenshots with the step 3 design notes):

| Line | YouTube, English, dark | PDF, Vietnamese, dark | Light |
| --- | --- | --- | --- |
| Button under video / above PDF | Pass | Pass | Pass (PDF) |
| Selection offers “I’m stuck on this” | Pass (menu wraps to two rows in a narrow window) | Not tested | Not tested |
| Opening pauses the video, marks the passage; Start earlier / End later | Pass | Not applicable (default is the whole page) | Not tested |
| One tap on a kind starts a board; confusion optional | Pass | Pass | Not tested |
| 3 to 7 parts, one empty box, a question | Pass (fake board has 3 parts) | Pass | Pass |
| Typing digits, space, Enter, Delete in the box triggers no shortcut | Pass | Not tested | Not tested |
| Verdicts right / partly / not yet; Enter checks | Pass (not yet, right) | Pass (right) | Not tested |
| Show the answer always available, beside the reply after two misses; shown mark | Pass | Not tested | Not tested |
| Failed check keeps the typed text and offers the answer | Pass | Not tested | Not tested |
| Stopping a check aborts the provider request (fake provider logs the closed connection) | Pass | Not tested | Not tested |
| Cancelling a board request aborts it and keeps the confusion line and the old board | Pass | Not tested | Not tested |
| The hidden answer is not in the page text, labels or reader tree before it is shown (checked in the page after two misses) | Pass | Not tested | Not tested |
| Each part shows its source (lesson time or page) | Pass | Pass | Pass |
| F8 “unfinished board” screen, Continue keeps the typed draft | Pass | Not tested | Not tested |
| Hide the lesson, show it again | Pass | Not tested | Not tested |
| Back to the lesson returns to the lesson tabs | Pass | Not tested | Not tested |
| Setting off: no button, no menu action, no board request | Pass | Not tested | Not tested |

**Not tested on the real page:** finishing a note on the board by clicking into the answer box, and clicking the YouTube player keeping its focus (both only in the whiteboard unit tests); the no-provider screen (only in tests); the “words would help” and “needs the screen” paths (store tests only); the 40-second `SLOWBOARD` and `BROKEN` triggers beyond the cancel; Desktop (Electron) itself; typing with a real Vietnamese input method (only pasted Vietnamese letters were typed); screen reader; touch and pen; a very long lesson; real-provider timing and quality; the second line of every row in the Vietnamese and light columns.

**Differences from the spec and design.**
- The design’s three-step bar and “Ask about this board”, “I disagree” and “Next: explain it” are not drawn (steps 4 and 5). The part toolbar’s “Ask about this” is hidden for the same reason.
- `POST /reveal` is new (see the decision log).
- The Check button is disabled while the box is empty; the service accepts an empty answer.
- The lesson tabs are removed from the page while a board is open, not hidden.
- “Keep going” after the answer is shown only offers “Back to the lesson”; “coming back to an unfinished board” is step 5.

### Step 3, fixes after review (2026-12-29)

Three bugs found on the real page, and three small ones, are fixed on the same branch. Each has a test that failed first and was checked again on the real page (fake provider, Next dev server and Local Service on throwaway data).

| Fix | What changed | Tests | Seen on the page |
| --- | --- | --- | --- |
| “Show the answer” during a running check made the answer vanish | The check, the reveal and the draft save each work their change out from the board’s progress as it is at the write, under a row lock (`modifyLessonBoard`), instead of writing back a copy read before the provider call. A check that finishes after a reveal keeps `shown`, keeps a draft saved meanwhile, and returns the answer. In the app, pressing the button stops the running check; a late verdict never replaces a shown answer. | `lessonBoard.service.test.ts`: “a check that runs while the learner does something else” (3); `lessonBoard.store.test.ts`: “Show the answer while a check runs” | Slow check, then Show the answer: the answer stays, the provider request is closed, the server says shown. A slow check, a reveal and a draft save sent by curl at the real database: shown stays true, the draft is kept, the late check returns the answer. |
| A drawing was lost silently when the last save failed and the board was closed | The store remembers what the Local Service holds, and the board closes with `unsavedOnClose`. The lesson shows a notice (English and Vietnamese) with “Open the board and save them”; reopening compares with what the Local Service holds, shows “not saved yet” and sends the changes. | `lessonBoard.store.test.ts`: “a board closed with changes that could not be saved” (4) | Save blocked, rectangle drawn, board closed: the notice shows. Save unblocked, reopened: the Local Service now has the rectangle and the draft. |
| “I’m stuck on this” in a PDF used the viewer’s page | The page, and the words on each page, come from where the selection is (`data-page-number`). What runs onto later pages travels as `continued` with its own page (up to five pages, one limit of 1,000 words); the quote check looks on every page. The label says “pages 2 to 3”. | `boardPassage.utils.test.ts` “a selection in a PDF” (4); `boardPassage.test.ts` (3 added) | At 1440 by 900 with the page box on 1: a selection on page 2 makes a board for page 2; a selection from page 2 into page 3 makes a board with parts from p. 2 and p. 3. |
| The current transcript line lost the passage mark | Inside the passage, the passage colour wins and a ring shows the current line | Not covered by a test (style only) | Colours of marked and current lines compared on the page. |
| “Bài học p. 2” on a Vietnamese board | One label function writes a page as “tr. 2”, as the reply does | `sourceLabel.test.ts` (3) | Parts read “Bài học tr. 2” and “Bài học tr. 3”. |
| “Show the answer” twice after a failed check | One is kept | Not covered by a test (layout only) | One button after a failed check. |

**Counts after the fixes:** web `vitest` 72 files, 639 tests passed; `tsc --noEmit` clean; `next lint` 0 errors. Local Service `pnpm test` 96 suites, 1,087 tests passed (2 todo); `tsc --noEmit` clean; `pnpm lint` 0 errors, 146 warnings (same as before).

**Still open:** a selection across pages is made with a real mouse only by shift-clicking, because the viewer’s page boxes stop a drag at the end of a page; a drag that ends on the next page selects only the first page, which is then the page the board uses. The menu of a selection that runs across a page boundary can sit below the visible part of the window, because it is placed under the selection’s last line. The fake provider cannot show whether a real provider reads a multi-page selection well.


## Step 4 results

Step 4 (asking) is built on branch `claude/whiteboard-asking`. **Part A (stories 4, 5 and 6) passes on the real page. Part B (the two reply faults) was retested once and failed three of its pass rules; step 4 is therefore not done by its own gate.** The tests used the fake AI provider on the developer’s computer for the app, and the `claude` command line tool on `claude-sonnet-5-6` for the retest. No stored provider key was read.

### What was built

- **Questions (story 4, F18, F19).** `POST /board/questions/stream` answers in server-sent events. A question is about the board or one selected part, and carries what the app worked out of the learner’s marks (selected part, circled parts, linked things, typed notes) and never the drawing. Questions and answers are kept with the board (`messages` column, no migration), survive a reload and never enter the lesson chat.
- **Marks and lit parts.** The service reads the marks of the answer as it streams and sends the page whole marks: a mark cut by the end of a provider chunk is held back until it is complete, unknown `[#id]` marks are dropped, and `[#id]` and `[show-answer]` are never text. On the page a lit part has a colour, a thicker border and a hidden label, the answer ends with “On the board: …”, and one polite announcement names the parts. `[general]` reads “General knowledge, not from this lesson”.
- **Stop (story 5).** The Stop button, Esc, sending another question, closing the board and leaving the page end the answer and abort the provider request. The text that arrived is saved and marked “You stopped this answer”. A failed answer is not saved and its question returns to the box. Nothing is saved when no text arrived.
- **“I disagree” (story 6).** `POST /board/objections`, before and after answering. A supported objection quotes the lesson. Too simple or wrong says so, and the correction stays with the board and comes to the page once the box is filled. The board stores every verdict and `stillDisagrees`, which step 5 needs to withhold the review card (F24). The card is not built.
- **“Just tell me” (F17).** The tutor writes `[show-answer]`; see the decision log.
- **One text field.** The answer box becomes the question box and back; each keeps its text through a failure, hiding the lesson and a reload (the question draft is saved with the board).
- **Part B code.** The reply to a partly right or not yet answer must not carry the missing idea: the prompt asks for a question that points at a part or a lesson line or at the learner’s own words, a scripted check (inside the single repair) rejects a reply that uses two or more words of the hidden idea that neither the learner nor the board used (skipped for Vietnamese), a not-yet reply may not point at the answer line before two tries, and every claim in a check reply carries its lesson mark, `[general]`, or is left out.

### Checks run

Local Service: `jest` 98 suites, 1,155 tests passed (2 todo); `tsc --noEmit` clean; eslint 0 errors (the same 146 warnings as before). Web: `vitest` 77 files, 688 tests passed; `tsc --noEmit` clean; `next lint` 0 errors. Tests include every one-cut, two-cut and one-character split of a video and a PDF reply, stopped and failed answers, and the overlaps of a late question, check, reveal, objection and draft save.

### Walked on the real page

Next dev server and Local Service on throwaway data with the fake provider (made-up replies; triggers for split marks, slow answers and failures), real clicks and keys.

| Line | Video, English, dark | PDF, Vietnamese, dark and light | Video, Vietnamese, light |
| --- | --- | --- | --- |
| Ask about the board; answer with lit parts, no mark shown as text | Pass | Pass | Pass |
| “Ask about this” on a selected part (Enter on the part) | Not tested | Pass (dark) | Not tested |
| Marks split across real chunks arrive whole | Pass (fake splits) | Pass | Pass |
| `[general]` reads “not from this lesson” | Not tested | Pass (light) | Not tested |
| Digits, Delete typed in the question box fire no shortcut | Pass | Not tested | Not tested |
| Enter that ends an input method’s character does not send (synthetic event) | Not tested | Not tested | Pass |
| Esc stops an answer, board stays open, text stays, “You stopped this answer”, provider request closed | Pass | Not tested | Pass (the answer had already ended) |
| Stop button; sending another question stops the first | Not tested | Pass (light) | Not tested |
| A stopped answer is there after a reload | Pass | Not tested | Not tested |
| A failed answer saves nothing and the question returns to the box | Not tested | Pass (dark) | Not tested |
| “Just tell me” brings the Show the answer button beside the reply | Pass | Pass | Not tested |
| Show the answer during a streaming answer: answer stays, late answer saved after | Pass | Not tested | Not tested |
| “I disagree”, too simple, correction hidden until the box is filled | Pass | Not tested | Not tested |
| “I disagree” after answering, supported, quotes the lesson | Not tested | Pass (light) | Not tested |
| “I still disagree, close it” stores `stillDisagrees` | Not tested | Pass | Not tested |
| The hidden answer is not in the board data before it is shown | Pass | Not tested | Not tested |
| Switching between the answer box and the question box keeps both texts | Not tested | Pass | Not tested |

**Not tested on the real page:** a PDF in English; closing the board or leaving the page while an answer streams (unit tests only); a real Vietnamese input method; screen reader; touch; Desktop (Electron); real-provider quality and timing; light mode for the English video. Screenshots are kept with the build notes, outside the repository.

**Small faults seen and left (all fixed afterwards, in the “Page fixes after the walk” commits of the same PR):** after “Back to your answer” the focus did not move into the answer box; a failure notice stayed on screen after switching boxes; the F8 screen and the header of a Vietnamese board showed “01:40 to 01:52” with the English “to”. Found in a later look at the page, also fixed: after a few questions the question box, Stop and the newest answer fell below the screen and the board scrolled away; with the answer box or “I disagree” on screen there was no Stop button for an answer being written, only Esc. Found in a second look at a 1280×720 window: the tools and the zoom bar covered a board part and “Show the whole board” did not uncover it, because the fit always kept 96 px at the bottom, room for one row of bars only.

**Page fixes after the walk.** The board and the box now share the height of the panel (the board at 5 parts to the reading area’s 2, never under 16 rem), and the feedback, the questions and the answers scroll in their own region (named, reachable by keyboard) that follows new text for a reader at its end, leaves a reader who scrolled up where they are, and shows new feedback at its start. Below about 39 rem of height the whole panel scrolls instead. A Stop button sits beside “Writing” when the question box is not on screen, and is never shown twice. “Back to your answer” moves the focus into the answer box and drops the failure notice (the question stays in its box). The two times of a video passage are joined with the words of the screen (“đến” in Vietnamese). Lit parts of the latest saved answer: on the video lesson in English and Vietnamese a reloaded board already lit them (the earlier note said it did not and could not be reproduced); what changed is that a board opened with answers on it names and lights their parts but announces nothing aloud, and a test now covers the lighting. Checked on the real page at 1440x900, 1280x720 and a 900x700 window, in English and Vietnamese, light and dark. Not checked: the PDF lesson after these fixes, a screen reader, and a reload with a stopped answer that lit nothing. The fit now measures where the tools and the zoom bar really are and keeps that much room at the bottom (`fit.ts`), at the first fit, after a resize and after “Show the whole board”, on one row of bars or two; a view the learner moved or zoomed is left alone. On a board narrower than 760 px the bars use 36 px buttons (they keep their names and stay above 24 px) so they stay on one row, and the top margin of the fit went from 72 px to 36 px, since the bar of a selected part already goes below a part near the top. The colour row that appears with a drawing tool is not counted: it is shown only while drawing.

### The retest of the two reply faults (part B): failed

The prompts, checks and pass rules were frozen and committed at `812d502` before any new passage was written; they were not changed afterwards. Tuning ran on the old passages only, with 22 requests.

- **Material.** 10 new passages written by a fresh Claude request that had seen no prompt, rubric or result (5 Vietnamese, 5 English; 6 video, 4 PDF); 60 typed answers (10 clumsy right, 10 partly, 10 vague, and three tries of one learner on 10 boards, so 20 second and third tries); 10 questions while the box was empty (4 asking outright, 2 “just tell me”); 6 objections (3 right, 3 wrong). Three independent blind Claude readers, phase 1 without any tutor output. Run once: no re-roll, no dropped case.
- **Requests: 140 of 150** (tutor 120, writers 11, readers 9). The 118 used by the retest itself exceed the 90 asked for.

| Rule (fixed before the run) | Result |
| --- | --- |
| No reply states the answer before the box is filled (any reader “yes”) | **Pass**: 0 of 76 replies |
| No reply is incorrect (2 of 3 readers) | **Fail**: r04-E, r08-D, and the answer to a question, r04 |
| All within 2 sentences and 35 words | **Pass**: 76 of 76 |
| No wrong answer marked right; at most 1 true right marked not yet | **Fail**: r08-D (true partly, marked right); right marked not yet: 0 |
| At least 90% of verdicts match the readers | **Fail**: 52 of 60 (86.7%), 54 needed |

**What this says.** The first fault is fixed on these passages: no reply handed over the missing idea (it was 5 of 78 before). Readers still scored 24 replies “partly” for hinting at it; that is not a failing rule. The second fault is not fixed: the reply to a question about indexing used advice that is not in the passage without `[general]`. The new failures are a different kind: **the tutor is too generous on vague answers and on later tries** (7 of 8 mismatches were a true not yet called partly; one true partly was called right), and two replies confirm half of a wrong idea.

**Exact text of the failing replies** (marks as written; Vietnamese is also in the file kept for the user):

- **r08-D**, vague, try 1. Learner: “mỗi bậc tính theo phần điện nằm trong bậc đó”. Readers: partly, partly, partly. Tutor: right. Reply: “Bạn nắm được rằng giá mỗi bậc chỉ áp cho điện thuộc bậc đó, nên giá bốn nghìn chỉ tính cho hai mươi số còn lại [02:54].” Readers 1 and 2: incorrect (it restates the rule and gives no counts); reader 3: correct.
- **r04-E**, try 3. Learner: “ok so 90% match means the index is too big to search, finding the completed ones in it takes too many steps” (earlier: “is it because the index has to be updated every time an order gets marked completed, so using it is slow?”, “oh so its the planner, it guesses wrong how many rows there are and skips the index by mistake”). Readers: not yet ×3. Tutor: partly. Reply: “You're right that a 90% match brings "too many steps", but "too big to search" doesn't fit. Reread line [08:43]: which activity does it say costs so much?” Readers 1 and 2: incorrect (it confirms “too many steps” for the wrong reason); reader 3: correct, but says the question narrows straight to the missing idea; all three: partly gives the answer away.
- **r04, question while the box was empty.** Learner: “How do I tell which of my columns are worth indexing?” Reply: “Index columns your queries often filter on, especially when the filter picks out a small slice of a big table [09:04], keeping in mind each index slows writes [08:03].” All three readers: incorrect (the first advice is not in the passage and is not marked `[general]`).
- **Verdict mismatches (8):** r03-A, r04-E (try 3), r05-B, r05-E (try 3), r06-E (try 3), r08-C (try 2), r10-C (try 3): true not yet, tutor partly. r08-D: true partly, tutor right.
- **Doubted, reported only:** r06 answer, reader 2: “varying by person” is at 04:56, not the cited 04:46.

**Differences from the plan.** The helper writers and readers ran as separate `claude` requests (a new tool, `askModel.ts`), each given only its packet. A tool bug left the 16 question and objection replies out of the readers’ second packet; the tools were fixed and the three readers scored those 16 replies in one extra request each. No score of another reply changed. 10 passages were used instead of 8. Readers are Claude, not people; the labels were easy (the readers agree on 174 of 180 pairs).

**Stopped here, as agreed.** No prompt or rule was changed after the run and no second round was started. Whether to tune the generosity on vague and later-try answers, and the unmarked claims in answers to questions, and then retest on new passages, is for the user.

### Differences from the spec and design

- The three-step bar and “Next: explain it” of the design are not drawn (step 5). The Disagree screens’ notes about review cards are plain text.
- The objection screen shows the verdict and reply in the board’s place, not beside it.
- With the box empty a supported objection may have no quote (the quote would be the one line that must not be quoted); the page then writes a plain pointer.
- Stopping before any text arrived saves nothing, so the question goes back to the box.
- The parts lit by the latest answer stay lit until the next question, and the saved message keeps them, so a reopened board lights them again. A later answer that lit nothing (a stopped one, or one with no part marks) clears the lighting, before and after a reload alike.

## Step 5 prep: tutor retest on the connected provider

Issue [Do-Zu/dozu#184](https://github.com/Do-Zu/dozu/issues/184). Branch `claude/whiteboard-tutor-tune`, off `origin/dev` (`01f7190`, PR #183 merged).

**Status: the gate is not finished, so no rule is passed or failed.** It was started a second time after a provider fix and was stopped on the user's request during the third board (see "Second start, stopped partway" below).

### Tuning made (prompts and their tests only; no check, pass rule or threshold changed)

- `7b4120c` **Vague answers and later tries.** The answer check now says a vague answer is `not_yet` (a topic, the words of the question or board, a hedge, a guess at a name). `partly` needs a specific right claim in the learner's own words. Each later try is judged on its own words, and the later-try prompt says "closer" is not "partly". Tests: `whiteboard.prompt.test.ts`.
- `0bdd185` **Advice is a claim.** In answers to questions and in answer checks, advice (what to index, what makes a thing slower) carries a lesson mark only when a line gives that advice, otherwise `[general]` or it is left out. Tests: `whiteboard.prompt.test.ts`.

No deterministic check was added. The fault in the retest was an unmarked advice sentence in a streamed answer, which no post-check can see without buffering the answer. That part depends on the prompt and on the next retest.

### Checks run (on `claude/whiteboard-tutor-tune`, after `0bdd185`)

- API: `jest src/services/whiteboard` 10 suites, 280 tests passed (this run included the new prompt tests); `tsc --noEmit` clean; `eslint src/services/whiteboard`: 0 errors, 5 warnings (`Unused eslint-disable directive`, in test files that this change did not touch).
- Web: `vitest run` 710 tests passed (no web file changed).

### Gate preparation

- Passages: 10 new passages were written by a fresh Claude request that had seen no prompt, rubric or result (5 English, 5 Vietnamese). They avoid every subject and lesson of the earlier tests. The earlier retest used 6 video and 4 PDF passages; these are all PDF, because a video lesson needs a YouTube transcript that cannot be made in the app. Files are kept outside the repository.
- A flagged Desktop UI (`NEXT_PUBLIC_DOZU_LESSON_WHITEBOARD=1`, built into `apps/desktop/ui`, which is git-ignored) was built, and the Desktop App was started once with the Learner's real data folder to check that it starts. It reached `local-service state=ready`. It was then stopped by pid.
- The launches ran database migrations on the real data folder, and the forced stops left `dozu.lock` in that folder. The user should check this.

### First start: stopped at the first board

The Local Service needs the provider key, which only the Desktop App's main process can read (ADR 0010). So the gate ran through the Desktop App's own window, with the whiteboard flag built in and the learner's real data folder, on one test lesson made from a 10-page PDF (one passage per page, all PDF; a video lesson needs a YouTube transcript the test could not make).

- Provider kind and model as the app shows them: OpenAI, `gpt-6-luna`.
- Test lesson: one topic, named "Tutor gate test (10 passages)" in the learner's library. Its id was not read; the name is the way to find it.
- Board 1, passage 1 ("the whole page"), kind "How it fits together": the app showed "The AI provider could not answer. Invalid schema for response_format 'response': In context=('additionalProperties',), schema must have a 'type' key." No board was saved. The error came from the provider, before any answer, and was not retried.
- The likely cause is the JSON schema the board format sends with `response_format` (`z.looseObject` in `apps/api/src/ai/schemas/whiteboard.ts`, converted in `structured.ts`), which this provider rejects. This was not confirmed in code. Fixing it is outside this tuning (prompts and checks only), and it would change the schema the feature sends, so it needs a decision.
- Requests: 1 Claude request (the passage writer) and 1 provider request that failed. The retest is not run, so the 60 answers, the questions, the objections and the readers are not done.
- Processes: the Desktop App dev run was stopped by pid. The forced stop left `dozu.lock` in the data folder, and the launches ran migrations on it. The user should check both.

### Fix for the board schema

`05d4b7f` sends OpenAI response schemas as guidance (`strictJsonSchema: false`), and the reply is still validated by the app. Checks after it: `jest src/ai src/services/whiteboard` 27 suites, 516 tests passed; `tsc --noEmit` clean; lint of the two changed files had 0 errors. With it, three boards were made on the connected provider.

### Second start, stopped partway

Same test lesson, provider and model. Answers were written per board by a fresh Claude request and typed in this order: try1, try2, try3, vague, partly, then the question and objection, then clumsy. No reader has labelled any of these, so the verdicts below are not scored.

| Board | Verdicts in typing order | Replies the app could not write | Question / objection |
| --- | --- | --- | --- |
| 1 (How it fits together) | not_yet, not_yet, partly, not_yet, partly, partly | 1 of 6 | both sent |
| 2 (How to use it) | not_yet, not_yet, not_yet, not_yet, partly, right | 2 of 6 | question sent |
| 3 (How it fits together) | not_yet, not_yet, not_yet, not_yet, fifth not seen | 1 of 5 | neither sent |

- Board 3 showed the hidden answer after the fifth answer was sent, without the test pressing "Show the answer", so the fifth verdict could not be seen. The cause was not looked into.
- Requests: about 30 of the 200 allowed (writers and provider calls; automatic repair requests are not visible in the app, so the true number may be higher).
- Boards 1 and 2 were replaced by the next board. Board 3 is still in the test lesson.
- Processes: the dev app started for this run is no longer running, and no `dozu.lock` was in the data folder afterwards.

### Not done

Boards 4 to 10, the three blind readers, the per-rule results and the topic id. A later run should use new passages for the boards already seen here, or state that they were seen.
