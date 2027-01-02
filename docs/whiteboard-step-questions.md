# A question after each step

Status: **built, behind the trial switch, and not tested for quality.** The design was approved by the user on 2027-01-01 on a design canvas (kept outside the repo; where this text and the canvas differ on how a screen looks, the canvas wins). The player, the Local Service and the checked sample page are built and covered by tests. **Whether the AI writes questions that are right, fair and worth answering has not been tested:** the AI test described below has not been run, and the practice for it ([result](#result-of-the-practice-2027-01-01)) ended with no question passing the checks in code. Nothing here is on for learners: it is part of the step-by-step explaining that is on trial under "Why it works" ([how it works today](lesson-explain-flow.md)), with its switch off in release builds.

## Why not a quiz again

Three-choice quizzes after each step were tested twice in December 2026 and dropped. Someone who saw only the quizzes, and not the explanation, got 95% and 98% right. They were also often read-offs: the explanation had just said the answer.

This design changes two things. The learner answers by tapping a part of the board, so the AI writes no wrong choices. And the question asks about a new case, so the answer is not the last thing that was said.

One weakness stays. Someone who already knows the subject can answer without listening. So a question is practice, not a measurement: it has no score, nothing is saved, and it never counts as a check of understanding.

## What the learner sees

1. **The step ends with one short question**, shown where the sentences appear and read aloud when there is a voice. While it waits, the parts of the board stand as large tiles with their names (without the arrows), and the picture comes back for the help and for the reason.
2. **Right:** the part turns green, and one sentence says why.
3. **Not right:** the picture is back, framed close to what the sentence that helps is about, the part is marked "Not this one" if it fits, and the sentence is told again. The learner gets one more try, with the tiles again and the part already tried crossed out.
4. **Missed twice, or "Show the answer":** the answer lights up with the same reason.
5. **Next is always there.** Pressing it skips the question. A step with a question never moves on by itself: not while the question waits, not in the help, not after the reason. (A step without a question does, see [A step without a question](#a-step-without-a-question).)
6. **A small button turns questions off** and is remembered.
7. **At the end**, the steps that took more than one try are suggested for hearing again. A skipped question leaves no mark.

A step without a fair question ends with Show me again and Next, and goes on to the next step by itself after 5 seconds.

With a keyboard or a screen reader, the tiles are a group of choices with their names. Dozu's drawing tools and the zoom bar are hidden while a question waits.

## How it works

**The questions are written in their own request, after the explanation.** The Local Service tells the explanation as before. When the last step has passed its checks and `completed` is sent, the explanation counts as finished. Only then does it make one more request to the same provider with the told steps, and asks for one question per step. The questions arrive one by one on the same connection and the page keeps the ones that pass.

**Why a separate request.** The first design wrote the question as the last field of each step, in the same request. The practice ran that way and the explanations got less reliable (see the result below). With its own request, whatever goes wrong with the questions cannot change the explanation:

- The request runs at reasoning effort `low`, with no retry and no redo, and it has its own time limit (90 seconds).
- It is not sent when the explanation ended with `words`, was stopped, failed, or the learner turned the questions off (`questions: false` in the request).
- A failed, cut or late request, or a question that is left out, never shows an error, never makes the explanation `lost` or `retrying`, and never moves the step the learner is on.
- Closing the connection (leaving the lesson, closing it, asking again) stops it.
- The log holds counts and reason codes only, never the text of a question or a passage.

Each question has these fields:

| Field | What it holds |
| --- | --- |
| `ask` | The question: one or two short sentences, with a new case or a changed condition |
| `answer` | The id of the one part of the board that answers it. The ids and names are the ones the player shows |
| `why` | One spoken sentence with the reason. Said when the answer is right, and when it is shown |
| `help` | Which sentence to tell again after a wrong tap: its step and its number, from this step or an earlier one |

The AI may leave a step out when it has no fair question. The parts that can be tapped are worked out from the told steps, by the Local Service and again by the page with the same rules: every thing placed and every text written, less what a `keep` let go, and at least three of them.

Checking a tap compares two ids in the page. It needs no AI request, so the reply is instant and uses none of the learner's quota.

### Checks in code

A question that fails one is left out, and the explanation is kept. The reason codes are `empty-field`, `too-few-parts`, `answer-not-on-board`, `names-an-id`, `wrong-language`, `not-spoken`, `names-the-answer`, `help-not-told` and `help-is-the-answer`; a line the AI wrote badly is `malformed`, `unknown-step`, `repeated-step` or `out-of-order`.

- The answer is one of the parts that can be tapped at the end of that step, and there are at least three.
- The question, the reason and the help do not name a part by its id, are in the asked language, and can be read aloud.
- The question does not contain the name of its answer.
- `help` names a sentence that has been told, not a later one, and it does not say the answer in the words of the reason.

### Where it lives

| What | Where |
| --- | --- |
| The prompt, the example, the checks, the reading of the stream | `apps/api/src/services/whiteboard/explain/question*.ts`, `explain.service.ts` |
| The packet the page receives | `event: 'question'`, with the step (`index`) and the question, after `completed` |
| Keeping the questions, the switch | `lessonBoard.service.ts` (`explainStream`), `lessonBoard.store.ts` (`Explanation.questions`) |
| The rules of playing one | `apps/web/src/components/whiteboard-player/engine.ts` (pure), `questions.ts`, `askView.ts` |
| What is drawn | `AskTiles.tsx` (the tiles), `AskLayer.tsx` (the marks on the picture), `Player.tsx`, `tutorCamera.ts` (`frame`) |
| The size of the tiles, what to frame and dim for the help and the reason, where a mark goes | `askGrid.ts`, `askFrame.ts`, `askMarks.ts` (pure, with tests); `nextButton.ts` (what Next says) |
| The words, English and Vietnamese | `apps/web/messages/{en,vi}/whiteboard.json`, `whiteboard.player.ask` |
| The checked sample, with no AI | `samples/immune.ts` (`questions`), on `/whiteboard-sample` |

### What the player does

- A step with a question ends with it, told where the sentences were and read aloud when there is a voice. The tutor then waits: a step with a question never moves on by itself.
- A question that arrives late opens at the step that ended, if the learner is still there, without moving the keyboard focus or the Next button. If the learner has moved on it is not shown, except when they hear that step again. Opening it shows no spinner. The one wait there is, a step that ended without a question and may still get one, is described under [A step without a question](#a-step-without-a-question).
- A wrong tap brings the picture back, framed at a readable zoom on what the sentence that helps is about (the missed part is marked "Not this one" if it fits; the rest is dimmed), and tells that sentence again (its place in the lesson is lit). The part tapped is kept (`tried`): for the second try the tiles come back with it crossed out and not tappable, and a tap on it does not use up the last try. A second miss, or "Show the answer", brings the picture back at the answer and what it is joined to, with the rest dimmed, marks the answer and tells the reason.
- Next always skips. A skipped question leaves no mark and nothing is saved.
- While the question waits, the parts are real buttons over the board (in screen pixels, not scaled with the board), in the order they came on the board; the picture behind is hidden and cannot be reached (`inert`). The columns follow the width (`askGrid.ts`). The camera holds still so each tile glides from where its part stood (not with reduced motion). The drawing tools and the zoom bar are hidden while the question waits and while the help is told; the zoom bar is back for the reason.
- Hearing a step again, jumping to another, pausing, muting, leaving, and trying again after a lost explanation all work with a question open.
- At the end, steps that took more than one try are offered for hearing again, each as a button; the track marks them with a redo sign, and steps answered at once with a check.
- A small button next to the voice button turns the questions off (`aria-pressed`). It is remembered on this computer (`localStorage`, key `dozu.whiteboard.questionsOff`) and is sent with the next request.
- A keyboard or screen reader finds the tiles as one group of buttons, named with the question (arrow keys move between them, Enter or Space taps; the tried tile says so and cannot be tapped). Right and wrong are said in words on the part and in the announcement, not by colour alone. With reduced motion nothing animates.

### Larger parts while a question waits

Status: **approved by the user on 2027-01-02, built.** Looked at in the browser on `/whiteboard-sample` (light and dark; 1264×795, 1024×768 and 390 px wide; a wrong tap then a right one, "Show the answer", two wrong taps, keyboard only). Not seen in a browser: reduced motion (the tiles skip their glide in code) and the real lesson page and the Desktop App window, whose panel may differ from the sample page's. One measure to say: at 1024×768 the panel is 361 px wide and its board 240 px high while a question waits, so the tiles are 170×70 px and their names 15 px (rule 1 allows 15 below 72 px high). To make everything fit there, a panel narrower than 480 px sets the sentence at 19 px instead of 21 px. The screens are on a design canvas kept outside the repo.

**The problem.** To show every part at once, the camera shrinks the board: to 30% with 7 parts in a 1264 px window, and to 17% with 10 parts in a 1024 px window. The names to choose from cannot be read, and at 1024×768 Next is below the edge of the window. Arranging the same picture better, with its arrows, only brings 10 names to about 10 px.

**What changes.** While the question waits, the parts stand in even rows as large tiles, without arrows. The picture comes back for the help and for the reason.

| Moment | On the board |
| --- | --- |
| The question is told, and waits (`ask`) | The parts glide from their places into tiles. Arrows, labels, the zoom bar and the notes over the board are away |
| A wrong tap (`help`) | The picture is back, close to what the sentence that helps is about, with the missed part marked if it fits. The zoom bar stays away |
| The second try (`ask`) | Tiles again. The part already tried is marked with a cross, says so to a screen reader, and cannot be tapped |
| Right, or shown (`why`) | The picture is back, close to the answer and what it is joined to. The rest is dimmed. The zoom bar is back |

**Rules**

1. **Names are 16 px, and 15 px where the tiles are low (under 72 px).** They wrap and are never cut. A tile is at least 56 px high. The rows share the height of the board: each is as high as its names need, the rest is divided, and a row is at most 92 px. A row with one long name grows and the others keep what is left, so the grid scrolls only when the rows really do not fit at their names' height (the padding above and below goes from 12 to 6 px first).
2. **Columns follow the width of the board:** as many as fit at 130 px or more with 10 px between them, at least 2 and at most 5. That gives 4 at 620 px, 3 at 450 px and 2 at 358 px. If the rows do not fit the height, the tiles scroll inside the board.
3. **The order is the order in which the parts came on the board,** so it does not hint at the answer.
4. **In `help` and `why` what is framed is readable.** The sentence's own things, or the answer and what it is joined to, may go down to the zoom where the names of the parts are still 14 px (names are 18 px at 100%, so 0.78), rather than leave out one that belongs with them. The part that was tapped wrongly is added only if it fits at the steps' least zoom (0.875). What does not fit is left out of the frame, not made small. A mark ("Not this one", "Right", "The answer") is drawn only when at least 60% of its part is in view, so that it is clear which part is meant: it goes above the part, below it when above would cover an arrow's label or head or leave the board, and moves sideways to stay in view. For a part out of view a screen reader is still told in words. Text smaller than a name, such as an arrow's label, is then a little under 14 px.
5. **Everything fits at 1024×768 without scrolling the panel.** "Your turn" and "Show the answer" share a row. Next says only "Next", because the track above already names the steps; its full name stays for screen readers and as a tooltip. At the last step it still says "See the whole picture". In a very narrow panel (under 400 px), or a narrow one (under 480 px) while a question is in play, "Show me again" is its icon only, with its name for screen readers, and so is "Get a voice" in a narrow panel while a question is in play. A narrow panel has no empty row for the source of the sentence.
6. **With reduced motion** nothing glides: the tiles and the picture are just there.
7. **Nothing behind the tiles can be reached** with the mouse, the keyboard or a screen reader while they are up, and nothing of it shows through: the scene and the learner's own drawings are hidden (the board store is not touched, so its undo history is the same) and come back after. The three notes over the board (no voice, voice ready, voice gave up) are away for the whole question, its help and its reason.
8. **A question that arrives late** still does not take the keyboard focus.

**What stays as it is:** the questions and how the AI writes them, the checks, the two tries, what is read aloud and when, the final whole picture, and the trial switch.

**Steps, each its own commit:** (1) the grid and what to frame in `help` and `why`, as pure functions with tests; (2) the tiles and the second try; (3) the camera and the dimming for the help and the reason; (4) the caption row and the short Next; (5) this document brought up to date. Done in that order: `askGrid.ts`/`askFrame.ts`; the tiles and `tried`; the camera with `frame`, the dimming, `showZoom`, and marks that move below their part when above would cover a label or the head of an arrow; the caption row and `nextButton.ts`.


## A step without a question

The user's words on 2027-01-03: "Each step explain, if not contain question, auto next step after 5 seconds". This replaces "nothing moves on by itself" for steps that have no question, and only for them.

**When.** A step that has ended (`phase: 'ended'`, `beat: 'sentence'`, not `waiting`) and has no question goes on 5 seconds later (`AUTO_NEXT_MS`, one value, not scaled by the speed button) by doing exactly what Next does: the next step; from the last step of a complete explanation the whole picture; from the last ready step while more is written, the same "still writing" wait as Next, which continues when the step arrives. With questions turned off no step has one, so every step goes on. An explanation that was lost, at its last step (the "Try again" note shows), does not go on: the learner decides.

**A question that may still come.** The questions arrive on the same connection after all the steps, in step order (`questionSession.ts` hands over each as soon as it passes its checks and drops one that is out of order), so a step can end before its question exists. Going on at 5 seconds would lose it silently. So the page knows whether a question may still come for the step (`questionsSettled` in `autoNext.ts`): no, when the step has one, when a question for a later step has arrived, or when the questions are over. "Over" is `Explanation.questionsEnded` in the store: set when the connection ends after `done` (finished, failed or cut), or at `done` when no question was asked for (turned off, or words only). While it may still come, the step holds, for at most 15 seconds from its end (`QUESTION_HOLD_MS`), and then the 5 seconds start anyway (at most 20 seconds in all). A question that arrives in the hold or in the countdown opens as it does today, and the countdown is gone. While holding, one short quiet line says so at the top right of the board ("Seeing if there is a question for this step…"); it takes no room and has no spinner.

**The learner can always stay.**

- The round Pause button is shown in its usual place during the hold and the countdown. Pressing it, or Space or K, stays on the step: the countdown ends and does not come back until a step is told again (Show me again, Next, a jump). K also works when the focus is on Next, where it is when a step ends; Space there is Next's own. If the focus was on Pause it moves to Next.
- Touching the board (pointer down, the wheel, a key that writes or moves) stays as well, so no drawing or half-written note is lost to a step that moved.
- An open reading-voice popup holds the countdown, and the 5 seconds start again when it closes; the same while the page or window is hidden (`visibilitychange`). The wait for a question keeps what was waited.
- Mute changes nothing. The first sentence of the next step is already made ahead by `speechAhead.ts` while the step waits, so there is no silence after the 5 seconds.

**What it looks like.** A calm fill runs across the Next button over the 5 seconds (a Web Animation); the label stays, so the button keeps its width. With reduced motion there is no moving fill: the seconds left are text beside the button ("Going on in 3 s"), and in a narrow panel "Show me again" is its icon only meanwhile so the row does not wrap. The same for "Get a voice" when no voice is installed: its words give way first, then those of "Show me again", below widths measured in both languages (`countdownRow.ts`: 548 and 450 px with the fill, 660 and 553 px with the seconds as text), so the row stays one line of 44 px. With the seconds as text the row still wraps under about 421 px (English) or 455 px (Vietnamese), where nothing is left to shorten. A screen reader hears one polite announcement when the countdown starts (that it goes on in 5 seconds and how to stay), not one per second, and "Staying on this step." when the learner stays. The focus is never moved by the step that starts by itself beyond what the focus rule already does.

**Where it is.** `autoNext.ts` (the decision: `off`, `hold` or `count`, and `questionsSettled`), `autoNextClock.ts` (the timer: one countdown per end of a step, cleared at once by anything the learner does, so Next at 4.99 seconds cannot be followed by a second step), `useAutoNext.ts` (the hook), `AutoNextParts.tsx` (fill, seconds, wait line). On `/whiteboard-sample` step 1 has no question and goes on; steps 2 to 4 wait for the learner.

## The AI test

It answers one question: can the learner's own AI provider write tap questions that are right, fair and worth answering? It uses the explaining prompts and checks that are on `dev`, and the request that writes the questions. It changes nothing in the app.

**The numbers below were planned for the first design, with the question in the same request as the step.** With a separate request each session takes one more request, and the request has not been run against a real provider at all, not even in practice. Count the budget again and get the user's yes before running it.

| | |
| --- | --- |
| Passages | 8 new ones: 4 English, 4 Vietnamese; 4 video, 4 PDF; 8 subjects. Made up, and written by someone who has not seen the prompts |
| AI requests | At most 28: 10 for practice, 16 for the test (8 sessions, each with at most one redo), 2 spare. The script refuses number 29 |
| Provider | The user's connected provider, through the Desktop App's own AI client, reasoning effort `low`, as in the earlier tests |
| Retest | None included. A retest needs the user's yes |

Practice uses other passages. The prompts are committed before the test and not changed during it. The 8 passages kept for the retest of the explaining test are not used here.

### Readers

All readers are AI readers that have seen neither the prompts nor each other's answers.

- **Two listeners** get the explanation up to the end of a step, the board, the question and the names of the parts. Each picks the part they would tap. They do not see the marked answer.
- **Two judges** get the same, and then the marked answer, the reason and the sentence that helps. A third judges only what they disagree on.
- **One cold reader** gets only the question and the names of the parts, in mixed order.

### Rules for passing

1. **The answer is right.** No question has a marked answer, or a reason, that is false or against the lesson.
2. **There is one answer.** For at least 90% of the questions, both listeners pick the marked part.
3. **It makes you think.** For at least 80% of the questions, no sentence of the explanation already said the answer, and the wording does not give it away.
4. **The help helps.** For at least 80% of the questions, the sentence told again bears on the question and does not simply say the answer.
5. **There are enough of them.** At least half of all steps have a question that passed the checks in code, and every session has at least one.
6. **Still quick.** The first step is ready within 10 seconds in at least 6 of the 8 sessions.

Recorded, without a pass mark: the cold reader's score, next to the 95% and 98% of the old quizzes; the questions left out and why; requests and redos; time to each step.

**The cold score has no pass mark this time, and that is softer than the last test.** There it had to be at most 50%. AI readers know the subjects of these passages, so the number mostly shows what the reader already knows. Rule 3 looks at the part we can control: whether the explanation or the wording hands over the answer.

If a rule fails: stop, and ask the user. Do not change the prompts and run again.

### What this test cannot show

- Whether the questions help real learners. The readers are AI models.
- Whether the explanations themselves are good. That has its own test, which has not passed yet. A false explanation can still have a question that fits it, so questions should not reach learners before the explanations pass.
- Small differences. With about 15 to 30 questions, one question moves a result by 3 to 7 points.

## Result of the practice, 2027-01-01

All 10 practice requests were used, on 5 passages. **No question passed the checks in code, so the test was not run.** Its 18 requests are not used. None of the six rules was measured.

| | |
| --- | --- |
| Explanations that needed the redo | 5 of 5 |
| Explanations that stopped with no step | 2 of 5 |
| Steps kept | 9, in 3 explanations |
| Questions on the kept steps | 2, and both failed a check; the other 7 steps had none |
| First step ready, in the 3 that had one | 3.7, 8.5 and 8.8 seconds |

- **The explanation fails first.** A redo was asked for because of a move that used a thing not yet on the board (4 times) or a reply that was not valid JSON (once). The redo then wrote no question in any step.
- **The questions were weak.** The first replies held 5. Three asked back what a sentence had just said, and two were yes or no questions, which no part of the board answers.
- **One fix was made after the first 4 passages:** the redo now mentions the questions, yes or no questions are ruled out, and the instructions show a bad and a good example. The fifth passage did not show whether it helps: its explanation stopped at step 1, and that step had no question in either reply.

In the earlier explaining test, without questions, 8 of 22 recorded explanations needed the redo and 4 of 22 stopped. Those had other passages, and its prompts changed between some runs, so this only suggests that writing the question in the same request makes the explanation less reliable. It does not show it.

This is why the questions are now written in a request of their own, after the explanation: whatever the questions do, the explanation is the same as without them. That version was built and tested with fake providers only. **No real AI has written a question for it yet, so the quality of the questions is unknown.**

## After the test

The player, the sample page and the trial are built (see above). Whether the questions should ever reach learners waits for this test, and for the explaining test that has not passed yet.
