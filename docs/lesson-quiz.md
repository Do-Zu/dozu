# Lesson quiz: fewer clicks, no setup popup

Status: design and rules approved 2026-12-25. Built, in the three parts under "Delivery". A "lesson" is a `topic` in code.

Design canvas (private): https://claude.ai/artifact/BKYRY7UsgFpRnyZhcqBuyM
Eleven frames: question (playable), right answer, wrong answer, typed answer, check failed, type menu, results, nothing left to study, no questions, history, narrow panel. All questions and numbers on it are made up. Where this document and the canvas differ, this document wins; see "Differences from the canvas".

## Goal

The Learner opens the Quiz tab and answers. Ten multiple-choice questions, all right, take 11 clicks from another tab: one to open the tab, one per question. Today they take 34.

Covers the quiz inside a lesson, on the Desktop App and the Website, which share the code.

## Starting

- Opening the Quiz tab shows question 1 of a Smart mix. No start screen, popup, name or description.
- Links that open the Quiz tab (Home, Schedule, Flashcards) do the same.
- "Answer due quiz questions" on the Overview still starts a quiz of every due question, whatever the chosen length. Its menu label is "Due questions". "Another quiz" after it starts a Smart mix.
- Opening the tab saves nothing. The quiz is created with its first answer.

### Smart mix

Fixed rules, no AI call. Fill the quiz from these groups in order, without repeats, until it is full:

1. **Due**: next review is now or earlier, any status.
2. **Wrong**: status `relearning`.
3. **Weak**: see the rule below.
4. **New**: never answered.

Pick at random inside a group, then shuffle the chosen questions. If fewer are available than the chosen length, use what there is.

Groups 2 and 3 leave out questions already answered today. Without this, "Another quiz" would keep serving the same ones and "All caught up" would never appear.

### Weak

Weak means easiness factor below 2.0 **and** fewer than two right answers in a row (`repetition_number < 2`). This is the rule for the Smart mix and for the Weak type.

Today it is the easiness factor alone. That no longer works: a plain right answer now counts as "good" (SM-2 quality 4), which leaves the factor unchanged, so a weak question could never stop being weak. Question Health keeps its own rules.

### Types and length

One line above the question: type menu, length menu, "3 of 10", History, and "⋯" with Edit questions and Question health.

| Menu label | Selects | Description shown |
| --- | --- | --- |
| Smart mix | the rules above | What needs you most |
| All questions | every question (`initial` today) | Everything in this lesson |
| New | no tracking row | Not answered yet |
| Learning | status `learning` | Answered, not solid yet |
| Review | status `review` and due | Due again now |
| Weak | the rule above | You often miss these |
| Wrong | status `relearning` | Missed last time |

- Each type but Smart mix shows its count. A type with none is disabled.
- Choosing a type starts it. Lengths are 5, 10, 20 and All; choosing one starts a new quiz of the same type. The length is remembered on the device, 10 at first. The type is not remembered.
- Changing either during a quiz leaves the current one. Its answers stay saved.
- Questions are always shuffled.

## Answering

| Answer | What happens |
| --- | --- |
| Right | "Correct" with "I guessed" and "Why?". After 1.5 seconds the next question appears. A thin line shows the time left. |
| Wrong | The right choice and the explanation show. Waits for Next. |
| Fill in the blank | Equal to the answer, ignoring case and extra spaces: right at once, no check. Otherwise the answer check decides. Then as above. Accents count. |
| Free response | The answer check decides. Shows the Learner's answer and the suggested one. Always waits for Next. |
| Answer check fails | Shows the suggested answer and asks whether it matches: "Yes, I was right" or "No, I was wrong". Never counts as wrong by itself. |

- "Why?" stops the timer and shows the explanation, then waits for Next. Hidden when there is no explanation.
- "I guessed" marks the answer as a guess, so it comes back sooner. The timer keeps running.
- Hint shows only when the question has one.
- Back shows earlier questions, read only. Next returns.
- The line under the menus has one piece per question: green right, red wrong, dark for the current one, grey for the rest.
- Keys: `1` to `9` choose, `Enter` is Next or Check, `H` is Hint. They do nothing while a menu or dialog is open, and number and letter keys do nothing in a text field. `Enter` on a focused button must not act twice.
- "Correct" and "Not quite" are announced to screen readers.

### Effect on review dates

| Answer | Confidence sent | SM-2 quality |
| --- | --- | --- |
| Wrong | none | 1 |
| Right, "I guessed" | 1 | 3 |
| Right | 2 | 4 |

Always send a confidence with a right answer: a missing one is read as 5, "easy".

## Saving

- Each answer is saved on its own, and leaving at any point needs no warning.
- A wrong or self-marked answer is sent at once. A right one is sent when its 1.5 seconds end, or earlier if the Learner presses "Why?", goes back, or leaves the quiz. This lets "I guessed" change the answer before it is saved. Closing the app within that time can lose that one answer.
- Answers are sent one at a time, in order. The queue lives above the Quiz tab, because the tab unmounts when another is opened.
- A failed save is retried without interrupting the quiz. If answers are still unsaved at the end, the results say so and offer Retry.
- There is no resume. Questions not answered stay available for the next Smart mix.

## Finishing

- The last answer leads to the results in the same place: score, then each question missed with the Learner's answer and the right one. "Show all" adds the rest.
- "Retry wrong ones" is the main button. It is practice only: nothing is saved, and it changes no review date, points or history. With nothing wrong it is left out and "Another quiz" is the main button.
- Points, lesson progress and the streak are updated once, when every question of the quiz is answered.

## History

- One row per quiz, newest first: type, date, score. An unfinished one shows "3 of 10 answered" in place of a score.
- Quizzes made before this change have no type and show their saved name.
- A row opens the results view for that quiz, with the answers given. Retry and "Another quiz" are not shown there.
- An unfinished quiz does not count in the last quiz score on the Overview or in the quiz statistics on the profile.

History, Edit questions and Question health open in place of the quiz, with a back arrow. Going back starts a new quiz.

## Other states

- **Nothing left to study:** "All caught up", the date of the next review, and "Practice anyway", which starts All questions. It is an ordinary quiz and moves review dates.
- **No questions in the lesson:** "Create 10 questions" generates, saves and starts the quiz, with the usual question types and medium difficulty. "Write my own" opens Edit questions. Stop, keep what arrived, error and retry work as in the shared generator. With no Provider connected, show the same notice as the other generators. More options stay in Edit questions.
- **Loading and load failure:** a quiet loading state, and an error with Retry.

## Look

- Colour shows status only: green right, red wrong. Status also has an icon or text.
- Colours come from the tokens in [design/ui-standards.md](design/ui-standards.md), so dark mode follows. The canvas shows light only.
- A narrow panel shows History as an icon, the length as a number, and leaves out "3 of 10".
- Strings in English and Vietnamese.

Removed: the six cards, the recommendation card, the statistics chart, the guide, the four-tab bar, the create popup, and the submit and exit dialogs.

## Data

Both the Website model and the desktop migration change (`pnpm db:generate:desktop`, then the table notes in `apps/api/src/desktop/db/README.md`).

| Table | Change |
| --- | --- |
| `quizzes` | add `type` and `client_key`, both nullable, `client_key` unique |
| `quiz_result` | add `finished_at`, nullable. Fill existing rows from `time_reviewed`. |
| `question_result` | add `user_answer_text`, nullable, for typed answers |

`quiz_result` is now created with the first answer. `questions_count` is the planned number, `correct_answers_count` the number right so far, and `time_reviewed` the latest answer. The number answered is the count of `question_result` rows.

## API

| Endpoint | Purpose |
| --- | --- |
| `GET /quiz/next?topicId&type&length` | The chosen questions, already shuffled, whether the lesson has any, and the next review date |
| `GET /quiz/counts?topicId` | Count per type, in one call. |
| `POST /quiz/answers` | Save one answer. The client makes a random `quizKey` for each quiz and sends it with `topicId`, `type` and `questionsCount` on every answer. The first answer with a new key creates the quiz. Returns `quizId`, `quizResultId` and whether the quiz is finished. A right answer without a confidence is refused. |

Saving an answer is one transaction: the answer, the quiz counts and the question's review date. Sending the same answer again, the first one included, changes nothing and returns the same result, so a retry after a lost reply is safe. When an answer completes the quiz, points and progress are recorded once, after the transaction.

`POST /quiz/create`, `POST /quiz/submit`, `GET /quiz/recommend`, `GET /quiz/statistics` and `GET /quiz/:quizId` are gone. `getQuizStatistics` stays for the profile, which calls the service directly. The Overview uses `GET /quiz/generate?type=initial` to list question ids, so that stays too, with no other type and no `shuffle` setting.

## Bugs this fixes

- #150: a shorter second quiz crashes the page, because the question position is kept.
- #157 and #158: the wrong wording in the submit and exit dialogs, which go away.
- Quiz progress sent by the web client carries the quiz's id as the lesson and a score of 0. The server already writes the right record, so the client should only update the streak. This also stops the quiz from reaching #159, which stays open for flashcards.
- `shuffle=false` is read as true. The setting goes away.

Progress rows already saved with a wrong lesson are not repaired.

## Differences from the canvas

- The answer check is not AI. The Local Service compares the two texts with its local embedding model and accepts a similarity above 0.75. The text is "Couldn't check this one. Does your answer match?", without "The AI".
- No score such as "8 out of 10" for typed answers. The check scores out of 4, and every accepted answer gets 4, so the number says nothing.

## Not in this work

A quiz across lessons; the flashcard quick quiz (`/quiz/local`), which keeps its own page; resuming a quiz; changes to Edit questions or Question health beyond how they open; the quality of the answer check.

## Delivery

Three pull requests from `dev`, merged with a merge commit.

1. **Saving and choosing:** migration, the three endpoints, the Smart mix and Weak rules, with tests. The old screen keeps working.
2. **The new quiz screen:** everything the Learner sees, and the bugs above.
3. **Cleanup:** delete the old pages `quiz/[topicId]/doing`, `history` and `result`, the unused copies in `quiz/components`, the replaced components and the unused endpoints. Keep `quiz/local` and what it uses. Update the desktop route patterns and `apps/desktop/test/app-protocol.test.ts`, which name the old paths.

## Tests

There are none for the quiz today. Add at least:

- Smart mix: order of groups, no repeats, short supply, nothing left, questions answered today left out.
- Weak: leaves the group after two right answers in a row.
- Saving: first answer creates the quiz, a repeated answer changes nothing, the last one records points and progress once, an unfinished quiz records neither.
- Confidence: right sends 2, a guess 1.
- Screen: the timer, "Why?", "I guessed", the keys, and a shorter second quiz (#150).

## Notes for building

From reading the code on 2026-12-25; none of this has been run.

- Screen: `apps/web/src/app/[locale]/topics/[topicId]/(topic)/components/tabs/QuizTab.tsx` and `components/quiz/`. State: `hooks/useQuizWorkspace.tsx`.
- The Overview starts a due quiz through `pendingQuizStart` in `context/TopicWorkspaceContext.tsx`. The queue of unsaved answers can live in the same context.
- API: `apps/api/src/services/quiz/quiz.service.ts`, `repositories/quiz/quiz.repo.ts`, `utils/quiz/quizSm2Helper.ts`. `applySM2ForQuestion` uses the global `db` and must take the transaction instead.
- `quiz.controller.ts` reads raw `req.query`, so schema defaults and conversions do not apply. New endpoints should use the validated values.
- A review interval of N days is stored in `next_review` as the instant the Nth day starts in the Learner's timezone (the client's `X-Timezone`), for questions and flashcards alike (`startOfDueDay`, #192). Learning steps of minutes are exact times. Rows written before #192 keep their old instant until the next review.
- A question missed the first time it is answered gets the status `learning`, not `relearning`, so it counts as Weak and not as Wrong. It is due the next day either way.
- History lists unfinished quizzes too (`finishedAt` is null). The Overview's last quiz score (`getLastQuizScore`) must skip them once the new screen can leave a quiz unfinished.
- A Website database needs the new columns, and `finished_at` filled for its old results. No Website migration is kept in the repository.
- Generated questions are saved with `POST /questions/batch`. The mapping from generated items is duplicated in `QuizGenerateTab.tsx` and `QuestionEditor.tsx`; share it. The generator asks for 20 questions by default.
- The answer check is `POST /feynman/compare/similarity`. Today a failed call is counted as wrong.

## Confirmed after writing

Confirmed 2026-12-25: the Weak rule, leaving out questions answered today, and the wording of typed answers under "Differences from the canvas".

Left out for now: an "I was right" button on typed answers marked wrong. The check compares meaning loosely, so a short right answer may be rejected.
