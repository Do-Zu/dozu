# What happens behind "Why it works"

One explanation, from the button to the final picture. It is a trial that learners don't see: with its switch off, "Why it works" makes a board as in [lesson-whiteboard.md](lesson-whiteboard.md). How it is built is in [lesson-explain-techniques.md](lesson-explain-techniques.md).

```mermaid
flowchart TB
    stuck["<b>1. Learner</b><br/>Presses I'm stuck here,<br/>then Why it works"]
    read["<b>2. Dozu, on this computer</b><br/>Reads that part of the lesson<br/>and asks for an explanation"]
    ai(["<b>3. Learner's AI provider</b><br/>Writes the plan,<br/>then one step at a time"])
    check{"<b>4. Dozu checks</b><br/>each piece as<br/>it arrives"}
    tell["<b>5. The player tells the step</b><br/>Voice, words and drawing together,<br/>and the lesson line is marked"]
    next{"<b>6. Learner</b><br/>presses Next"}
    whole["<b>7. The whole picture</b><br/>Closing it saves nothing"]

    redo["Asks once more,<br/>saying what was wrong"]
    chat["Lesson chat<br/>answers in words"]
    stop["Keeps the finished steps,<br/>says why it stopped,<br/>offers Try again"]
    wait["Still writing:<br/>plays by itself when ready"]

    stuck --> read
    read -->|"one request, streamed"| ai
    ai -->|"while it is still writing"| check
    check -->|"good"| tell
    tell --> next
    next -->|"no steps left"| whole
    next -->|"next step is ready"| tell

    check -->|"wrong, first time"| redo --> ai
    check -->|"wrong again,<br/>or connection lost"| stop
    check -->|"words are enough"| chat
    next -->|"not written yet"| wait --> tell

    classDef app fill:#dbeafe,stroke:#1d4ed8,color:#1f2937
    classDef outside fill:#fde68a,stroke:#b45309,color:#1f2937
    classDef goal fill:#bbf7d0,stroke:#15803d,color:#1f2937
    classDef trouble fill:#fecaca,stroke:#b91c1c,color:#1f2937
    class stuck,read,check,tell,next,chat,wait app
    class ai outside
    class whole goal
    class redo,stop trouble
```

**Blue** runs in Dozu, **yellow** is the learner's AI provider, **red** is what happens when something goes wrong, and **green** is the goal.

- **The AI writes while the tutor talks.** The player starts with the first step, so the learner doesn't wait for the rest. A step that arrives later never moves what is already drawn.
- **Only checked steps reach the learner.** The checks look at the quotes, the language, words a voice reads badly, and whether each arrow joins things that are on the board. A sentence whose quote isn't found in the lesson is shown as "Added by AI". The checks can't tell whether an explanation is true, so the player says to check it against the lesson.
- **A failure before the first step** goes back to the choices, with the reason. A failure later keeps the steps that came and says why it stopped: the provider stopped or the connection was lost, or the provider answered and the rest did not pass the checks (so it is left out).
- **Try again** keeps the steps on screen, where the learner is, while the new request runs. They are swapped for the new ones when the new first step arrives. If the new request fails before that, the old steps stay with the reason, and the learner may try again.
- **The learner can close it at any time**, not only at the end. The saved board of the lesson is never read or changed.
- **After the last step, one more request asks for a short question for each step** (see [whiteboard-step-questions.md](whiteboard-step-questions.md)). It is sent only when the explanation is complete and the learner has not turned the questions off, it runs on the same connection, and nothing that goes wrong with it changes the explanation or shows an error. A step whose question has not come, or did not pass its checks, ends as it always did. The quality of these questions has not been tested.
- **The voice** is the Dozu voice if the learner downloaded it, else one installed in Windows. Without either for the language, the words and drawings go on in silence, and the player says so (on the card that lists the steps, then quietly over the top of the board while it is told), with a button to get the Dozu voice. A sentence the Dozu voice cannot read in time goes on from the same word with the Windows voice, or the timer ([whiteboard-reading-voice.md](whiteboard-reading-voice.md)).

| Part | Where |
| --- | --- |
| Switch | `apps/web/src/lib/whiteboard-explain.ts` |
| Lesson page | `ExplainScreen.tsx` and `lessonBoard.store.ts` (`explain`), under the topic page |
| Player | `apps/web/src/components/whiteboard-player/` |
| Request | `POST /topics/:topicId/board/explanations/stream` |
| Prompts and checks | `apps/api/src/services/whiteboard/explain/` |
