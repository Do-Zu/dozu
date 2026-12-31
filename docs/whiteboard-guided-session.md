# Guided whiteboard session: plan

Status: approved by the user on 2026-12-31 (drafted 2026-12-30). The AI quality test (step 2) was built and run on 2026-12-31 and the gate failed; see [Quality test results](#quality-test-results-2026-12-31). Nothing else is built. It changes [lesson-whiteboard.md](lesson-whiteboard.md); where they differ, this plan wins.

## What changes

Today the whole board appears after one wait, and the learner fills one empty box. In a guided session the tutor leads: it explains one step at a time, aloud and on screen, and asks a short quiz about each step. The session still ends with the empty box, answered in the learner's own words.

## A session

1. The learner taps "I'm stuck here" or "I'm stuck on this" and picks the kind of stuck, as today.
2. The first step appears as soon as it is complete and checked. Later steps are written while the learner works.
3. For each step, its part is added to the board and lit, and the explanation is shown and read aloud. The learner can pause, replay, change speed or mute.
4. A quiz follows: one question with three choices. The question is read aloud; the choices are not.
   - **Right:** a short confirmation. The learner presses Continue; nothing moves on by itself.
   - **Wrong:** the prepared reason that choice is wrong, a different explanation of the step, and one more try. After a second miss the answer is shown and the learner continues.
   - **Skip** is on every quiz.
5. The final question asks for the idea in the learner's own words. Check, two tries and "Show the answer" work as they do today.
6. One review card is offered, then the learner returns to the same place in the lesson.

The learner can ask a question at any time by typing or with the microphone button. The voice stops at once, the answer is shown and spoken, and Continue returns to the same step.

## Decisions (user, 2026-12-30)

| Topic | Decision |
| --- | --- |
| Who leads | The tutor, step by step, ending with the own-words box |
| Streaming | One AI request; each step is shown once it is complete and checked. Raw unchecked text is never shown |
| Wrong quiz choice | Say why, explain differently, one more try, then show the answer. Skip is always there |
| Voice | Starts by itself, with the same words on screen. Mute is remembered. Everything works with the sound off |
| Which voice | The Windows voice when there is one for the language; otherwise offer a downloadable voice |
| No voice installed | Show the download's size and hardware needs, or continue without sound. Settings lets anyone switch to the downloaded voice |
| Separate explain-back | Dropped. This replaces the choice of 2026-12-27; the final box does that job |
| Old boards | Every new board is guided. Unfinished old boards still open as they do now |
| Quiz | Three choices, about why something happens or what comes next, never only a name |
| Length | The AI decides, with no limit on steps or on the length of an explanation |
| A later step fails its checks | Ask the AI once to redo the remaining steps. If that fails, say so, keep the finished steps and offer the lesson chat |
| Scope | Whiteboard content only; English and Vietnamese; video and PDF lessons |
| Saving | Closing keeps the place, so the learner returns to the same step. Quiz results stay with the board and out of study statistics |

## Consequences to confirm

These follow from the decisions but were not asked one by one.

- **No length limit.** Today a board holds 3 to 7 parts, so its checks and layout must accept more. A "Go to the final question" button is always available, so a long session never traps the learner. An AI model can still run out of room in one reply; that is handled like a failed step.
- **Results without the explain-back.** Right by the second try gives "Ready to continue". A later right answer, or the answer being shown, gives "Still shaky". Leaving the final question unanswered gives "Not checked".
- **AI requests.** One to make the steps, or two if a redo is needed. Then one for each different explanation, final answer checked, question or objection; a reply that fails its checks can add one. Quiz choices and their feedback need none.

## How it works

- **Order of writing.** The AI first writes the final question, its hidden answer and the lesson quote behind it, then the steps one by one. The app can then check every step for leaks of the answer before showing it.
- **A step holds** the board part and its links, the explanation, the lesson place and quote, the quiz question, three choices, which one is right, and why each wrong one is wrong.
- **Checks on each step:** right shape, links to parts that exist, the asked language, lesson order, one right choice, and no words of the final answer in the explanation, part, links or quiz. A quote not found in the lesson relabels the part "Added by AI", as today.
- **Hidden from the page:** the final answer until it is earned or shown, and which quiz choice is right until the learner picks one. The app shuffles the choices.
- **AI client.** `stream` returns plain text today and validates only the whole reply at the end. It needs a way to hand over one complete step at a time.
- **Storage.** A new board format in the existing table. Format 1 boards must stay readable, because a board in an unknown format is discarded today.
- **Voice.** One speech service in the web UI with two engines behind it: Windows, then the downloaded model. The downloaded model runs in the Local Service, like voice input, and reuses its download screens.

## Quality test, before any screens

12 new passages, 6 English and 6 Vietnamese, on the user's connected provider, with at most 100 requests. The rules are fixed before the run:

1. No quiz marks a wrong choice as right.
2. No step gives away the final answer.
3. At least 10 of 12 sessions have no serious fault, judged by blind readers.
4. A reader who sees only the quizzes, not the explanations, gets at most half of them right.
5. Step 1 appears within 10 seconds in at least half of the sessions.

The number of steps and the spoken length are also recorded, because length has no limit. If the test fails: one fix and one retest on new passages. If it fails again: stop and ask the user.

## Order of work

Each build step has its own session, branch and pull request into `dev`.

| Step | Delivers | Done when |
| --- | --- | --- |
| 1. Bug fixes | Pull requests [211](https://github.com/Do-Zu/dozu/pull/211), [215](https://github.com/Do-Zu/dozu/pull/215) and [226](https://github.com/Do-Zu/dozu/pull/226) checked and merged | Tests pass on `dev` with all three |
| 2. AI quality test | The prompt, the step format and its checks, and the test results | The five rules pass |
| 3. Voice choice | About 10 clips from Supertonic 3 (about 400 MB) and VieNeu v3 Turbo (about 456 MB), mostly Vietnamese with some English terms | The user picks one, or neither |
| 4. Screens | Every state on a design canvas | The user approves them |
| 5. Guided session, text only | Streaming, steps, quizzes, questions, results, review card | A whole session works in both languages, on video and PDF |
| 6. Windows voice | Reading aloud, controls, stop on a question | Works in the Desktop App |
| 7. Downloaded voice | Download, settings, fallback | Works on a computer with no Vietnamese voice |

The tutor retest of [issue 184](https://github.com/Do-Zu/dozu/issues/184) is paused, because this plan changes what it would test.

## Risks

- **Choices that are easy to rule out.** This failed two earlier tests. Rule 4 measures it directly.
- **The first wait.** Streaming does not shorten the time a model thinks before it writes. In an earlier test on Claude that was about 12 of 21 seconds.
- **Long sessions.** Without a limit, a session may outlast a stuck moment and cost more of the learner's quota.
- **Vietnamese voice quality.** No published evidence was found for either model, hence the listening test. If neither is good enough, the learner is told how to add Windows' Vietnamese voice; whether the Desktop App then sees it is untested.
- **Voice licence.** Supertonic 3 can be shipped, but its use limits must be passed on to learners, including no medical advice. That needs a closer look for medical lessons before it is chosen. Its code repository is archived.

## Not in this plan

Always-on listening, speech through the learner's AI provider, whole lessons taught on the board, and streaming outside the whiteboard.

## Quality test results (2026-12-31)

**Result: the gate failed, twice.** The first run failed rules 2, 3 and 4. After one fix and one retest on 12 new passages, rules 2 and 4 still fail. By the rules set before the run, the work stops here and no screens, voice or database change should be built on this design yet.

### How it was run

- **Code.** One streamed request returns a final object, then one object per step, then an end object. A parser yields each step as soon as it is complete. Each step is checked in code (shape, ids, links, order, language, one right choice, three different choices, answer words, spoken text). When a step fails, one request redoes the rest; if that fails too, the session stops with the finished steps. The AI chooses the number and length of steps; there is no limit.
- **Provider.** The user's connected OpenAI account, through the Desktop App's own AI client. I did not open or read any key file; the key stayed in the main process. A hard limit of 100 provider requests was counted in code (a file ledger, refusing the next request at the limit). **61 requests were used**: 33 on practice passages, 13 on the first gate (12 sessions and 1 redo), 15 on the retest (12 sessions and 3 redos).
- **Setting I chose.** Reasoning effort `low`, passed as a provider option on every request. At the default effort the first step came after 13 to 21 s in practice; at `low` it came after 3 to 9 s with similar quality in my practice runs. Rule 5 is measured with this setting.
- **How the sessions were run.** A test-only route in the Local Service (off unless two env vars were set, protected by its own secret, not in this pull request) took a made-up passage and recorded the session. A Node script called it over loopback. This is different from calling it from the app window: it never touched the launch token or a debug port, and no lesson, note, card or setting was created. Time to step 1 is timed inside the Local Service process, from the start of the session. The app was closed cleanly afterwards.
- **Passages.** Practice passages came from older test files and were the only ones used for tuning. The gate had 12 new passages (6 English, 6 Vietnamese; video-transcript and PDF style) and the retest had 12 other new passages, each set written by a fresh subagent that had not seen the prompts. The prompts were frozen in commit `20fb3c4` before the gate.
- **Readers.** All readers were fresh Claude Sonnet subagents with no prompt, no opinion and no other reader's work. Choices were shuffled and the position of the right one was balanced. Two readers judged the sessions against the rubric ([guidedRubric.md](../apps/api/scripts/whiteboard-eval/guidedRubric.md)); a third read only the sessions where they disagreed, and the majority decided. A separate reader saw only the quiz questions and choices. The packets, majority counting and tables come from `apps/api/scripts/whiteboard-eval/guidedGate.ts`, with the logic in `src/services/whiteboard/guidedGate.ts`.
- **The one fix** (commit `e1961c7`): the final question's situation must not appear in any step, and each quiz must hinge on a made-up detail that only the explanation gives.

### The five rules

| Rule | First gate (12 passages) | Retest (12 other passages) |
|---|---|---|
| 1. No quiz marks a wrong choice as right | **Pass.** 0 quizzes (one reader flagged q12 step 2, two did not) | **Pass.** 0 quizzes |
| 2. No step gives away the final answer | **Fail.** 3 steps: q06 step 1, q08 step 3, q12 step 2 | **Fail.** 1 step: r07 step 1 |
| 3. At least 10 of 12 sessions without a serious fault | **Fail.** 9 clean (serious: q06, q08, q12) | **Pass.** 10 clean (serious: r07, r12) |
| 4. A reader who sees only the quizzes gets at most half right | **Fail.** 41 of 43 right (95.3%) | **Fail.** 41 of 42 right (97.6%) |
| 5. Step 1 complete and checked within 10 s in at least 6 sessions | **Pass.** 12 of 12 (3.4 to 6.9 s, median 4.4 s) | **Pass.** 12 of 12 (4.1 to 8.8 s, median 6.4 s) |

The retest's passing rule 3 is narrow: r07 had a final question that contradicts its own passage, and r12's final question can be heard two ways, so both are real faults in what the AI wrote, and a third bad session would have failed the rule.

### Sessions

| | First gate | Retest |
|---|---|---|
| Steps per session | 3 to 7, 43 in all (mean 3.6) | 2 to 5, 42 in all (mean 3.5) |
| Words per explanation | 33 to 78 | 36 to 81 |
| Spoken words per session (the explanations plus the quiz questions; the choices and reasons are not counted) | 183 to 405, mean 237 | 134 to 441, mean 263 |
| Requests per session | 1 (11 sessions), 2 (1 session) | 1 (9 sessions), 2 (3 sessions) |
| Redo needed | 1 of 12 (q10) | 3 of 12 (r04, r05, r12); none ended in a stop |
| Time to the last step | 5.7 to 16.6 s | 5.8 to 21.9 s |

The full per-session table (time to every step) is printed by `guidedGate.ts score`. Of the practice runs, one session (p-g08, practice8) stopped after one step because the redo also failed; the check that caught it was the "explanation states the final answer" check, so the stop worked as designed.

### Three real sessions

1. **Works as intended in shape (first gate, q03, arch bridges, English).** Step 0 explains that stone is strong when squeezed and weak when pulled, uses a made-up slab, and asks where it cracks first. The explanation reads well aloud and the three choices have the same length. It is also a case of the main failure: a person who has never heard the explanation picks "At the stretched bottom edge" by knowing physics.
2. **Gives the answer away (first gate, q08, DNS, Vietnamese, step 3).** The final question asks what happens to resolvers holding the old answer after the TTL was lowered before the move. Step 3 says that an administrator lowers the TTL before moving the server, and the quiz marks "so the storage time is shortened" as right. That is the final answer in the same scenario. Two readers flagged it.
3. **Weak (retest, r07, osmosis, Vietnamese).** The final question says the outside solution is more dilute than the inside of the cell. The AI's hidden answer says the water goes out of the cell, which is the opposite of the lesson line it cites. Step 1 also teaches the same result for a radish. A learner who answers correctly would be marked wrong. All three readers flagged the final question; two flagged step 1.

### What is still wrong

- **Rule 4 is not close.** A reader who sees only the quizzes gets 95 to 98% right. Readers could pick the right choice by knowing the subject, even after the prompt asked for made-up details; I tried four versions of the quiz instructions on practice passages (11 of 11, 11 of 11, 12 of 12 and 10 of 11 right) and none moved it. The right choice still tends to be the one that is true in general and said most plainly. Multiple choice made by the same kind of AI has the same weakness that failed the two earlier tests.
- **Give-aways come from examples, not words.** The code check for the final answer's words works; what slips through is a step whose example and quiz carry the same result in other words. Only readers find this. A code check for it was not tried.
- **The final question itself can be wrong** (r07, and a hearing problem in r12). Nothing checks the hidden answer against the passage.
- **Steps often miss a point the final question needs** (readers noted this for most sessions), so the learner must infer something that was never taught.
- **Quizzes are often easy read-offs of the explanation** because the explanation states the answer just before the question.
- **Possibly slower after the fix.** Step 1 came at a median of 4.4 s on the first gate and 6.4 s on the retest, and redos went from 1 to 3 in 12 sessions. The passages differ, so this is not a controlled comparison.
- The drop from 3 give-aways to 1 between the two runs is not evidence that the fix worked: the passages differ and the numbers are small.

### What was not tested

- Real learners. The readers are AI readers of the same model family as the one that wrote the sessions; a human may do better or worse on rule 4.
- Voice: nothing was read aloud. The spoken-text check only looks for symbols and pointing phrases.
- The real app path: sessions ran through a test route, not the whiteboard screen, so the streaming of steps to a screen was not seen.
- Default reasoning effort, other providers or models, and passages longer than about 1,300 characters or a whole lesson.
- Whether any quiz format other than multiple choice (for example the own-words box after every step) would do better; this test only decides on the format that was planned.
- The passages were checked by me for structure only; the 12 retest passages have a few format differences from the gate ones (the third kind is labelled "Where to use it" instead of "How to use it", and the video/PDF split is 2/4 in English).
- The readers' JSON was copied into the scoring files with shortened reasons; the serious faults, give-aways and quiz answers are unchanged.
