# Guided whiteboard session: plan

Status: approved by the user on 2026-12-31 (drafted 2026-12-30). Nothing here is built yet. It changes [lesson-whiteboard.md](lesson-whiteboard.md); where they differ, this plan wins.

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
