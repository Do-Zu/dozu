# Lesson Overview tab: today's tasks and lesson chat

Status: design approved 2026-12-22. Built in two pull requests (Today and progress bar, then chat). A "lesson" is a `topic` in code.

Design canvas (private): https://claude.ai/artifact/4wUP8z5PuzXgqY7iNEz8pC
Five frames: tasks due, chatting, new lesson, all done, no AI provider. All numbers on it are made up.

## Goal

The Overview tab answers "what do I do today in this lesson?" first, then shows where the learner stands, then lets them ask about the lesson.

Top to bottom: header, Today, progress bar, chat.

## Header

- Lesson title (16px bold) and the edit button. The title wraps if it is long.
- Description only when there is one. No "Created on" date.

## Today

Computed by fixed rules, with no AI call.

| Order | Task | Required |
| --- | --- | --- |
| 1 | Review due flashcards | yes |
| 2 | Answer due quiz questions | yes |
| 3 | Learn new cards, within "new cards per day" | no, marked "Optional" |

- Start opens the Flashcards or Quiz tab and begins that session.
- Only the first unfinished task has the highlighted (dark) Start button.
- Counts are what can be studied right now, the same rule as the study screen, so Start serves what the count promises. A line such as "3 more later today" sits underneath.
- "Overdue" (red tag) means due before today.
- Done (green): nothing left due and something in the lesson was reviewed today. This is approximate, since only each card's latest review is saved. Show the next due date. Done rows carry no counts.
- Nothing yet (no cards, no quiz): "Generate flashcards" and "Take a quiz".
- The daily limits of the lesson's Anki setting apply to the study screen, and the counts follow it: new cards and reviews over today's limit are not counted, on the Today rows or in "later today". The progress bar still counts them as due or not started.
- Video watching, mindmap and note are not tasks: nothing records them.

## Progress

Replaces the four Flashcard Stats blocks.

- One thin bar over all the lesson's cards: green reviewed and not due, amber due, grey not started. Counts underneath.
- Last quiz score on the same line. Hidden when there is none. No streak, since it is not per lesson.

## Chat

- Grounded in this lesson. General knowledge is allowed but labelled "not from this lesson".
- Timestamps in answers seek the video. The current video time goes with each question.
- Answers and explains only. It does not create cards or quizzes.
- Quick prompts: Summarize, Explain simply, Test me.
- One saved conversation per lesson (database), with Clear.
- YouTube lessons first, PDF next. Other types say chat is not available yet.
- Once a conversation starts, Today collapses to one line and can be expanded.
- No AI provider connected: Today works as normal and the chat area offers "Connect provider".
- Replies in the language of the question.

### Choosing the model

Added after the first design, approved 2026-12-22. Canvas frame "6. Model picker".

- A chip at the left inside the chat box shows the provider and the model that answers. A narrow panel shows the model only.
- It opens one searchable list, grouped by connected provider, with a link to add or manage providers. A provider whose list cannot be read shows the reason.
- The choice is the app-wide one: chat, flashcards, quizzes and mind maps use it, and Settings shows it.
- Models that cannot chat (embedding, speech, image and the like) are left out, in Settings too. This is judged by the model's name.
- A provider connected with no model chosen shows "Choose a model", and nothing can be sent until one is.
- Locked while a reply is streaming. "Try again" uses the model chosen then.
- Not shown where no provider is saved (the Website test build). Replies carry no model label.

## Look

- Colour shows status only: grey not started or optional, amber to do today, green done, red overdue. Every status also has a text label or icon.
- Buttons on the Overview use the shared Button's 24px corners (rounded-3xl), Start buttons included. The chat box matches.
- The app has no success or warning tokens yet; add them, with light and dark values. The canvas shows light only.
- Desktop only (the lesson screen has no mobile layout). Strings in English and Vietnamese.

## Not in this work

Video, mindmap or note tracking; "quiz later" (the flashcard deferred backlog: starting it needs an AI generation and leaves the page, so it stays where it is today); creating content from chat; chat for media, text or website lessons; mobile layout.

## Delivery

Two pull requests from `dev`, merged with a merge commit.

1. Today panel, progress bar, header.
2. Chat.

## How chat finds its context

Decided 2026-12-22 when building the chat: search the lesson first, never send a long lesson whole.

1. **Source.** YouTube: the stored transcript segments. PDF: each page cut into chunks of about 120 words that keep their page number.
2. **Small lessons.** A lesson that fits in the search budget (1,800 words, about 12 minutes of video) goes in whole, with no search.
3. **Understand the question.** One small call to the learner's provider turns the question and recent conversation into up to three standalone search queries, in the lesson's language, and says whether the question is about part of the lesson or all of it. If it fails, the question itself is searched.
4. **Search.** Semantic search over the stored embeddings and a keyword search over the same text, merged by rank. Keywords catch names and terms, and still work when the embedding model cannot load.
5. **Widen.** Each hit brings its neighbours. The current video time (or PDF page) and any time or page named in the question are always included. Excerpts are sent in lesson order, with gaps marked.
6. **Whole-lesson questions** ("Summarize", "Test me") get excerpts spread evenly over the lesson, up to 5,000 words.

Cost: one extra small provider call per question on lessons over the budget.

The conversation is sent as text inside one prompt (the last 8 messages), since some providers handle multi-turn input poorly. A question and its reply are saved together; a failed reply saves nothing, a stopped one saves what had arrived.

## Notes for building

From reading the code; none of this has been run.

- Overview: `apps/web/src/app/[locale]/topics/[topicId]/(topic)/components/overview/TopicOverview.tsx`, mounted by `components/tabs/OverViewTab.tsx`. Tabs: `components/workspace/TopicWorkspace.tsx`.
- `GET /topics/:topicId` returns flashcard counts and the flashcard and question tracking rows. `TopicWorkspace.tsx` recounts on the client once cards load, so the panel must use one source.
- Verified (PR 1): cards never opened have no tracking row when the card was created by another user or before tracking existed. `GET /topics/:topicId` counts them in `total` only. `GET /topics/:topicId/flashcards/v2/learning` creates the missing rows, so the panel calls it first and treats an untracked card as new.
- Verified (PR 1): the quiz "review" type excludes due learning and relearning questions (and "learning" and "wrong" ignore the due date). PR 1 adds a quiz type `due`: any question with a tracking row whose next review is now or earlier. Questions never answered have no row and count as "new", not due.
- Verified (PR 1): a flashcard session starts from Overview by setting the tab and flashcard sub-tab (the learning view starts on mount). A quiz session cannot, since its state lives inside the Quiz tab, which unmounts when inactive; Overview sets a pending-start intent in the workspace context and the Quiz tab starts the quiz when it mounts. No AI call.
- Inactive tabs unmount, so streaming chat state must live above the tab.
- No chat exists. The LLM client takes a single prompt with no message history; SSE streaming exists for generation. There is no markdown renderer in the web app.
- Video seek and position: `seekTo` and `getCurrentPosition` from `useTopicWorkspace()`.

## Assumed, not yet confirmed

- Nothing due and nothing reviewed today: grey "Nothing due" with the next due date.
