# Lesson Overview tab: today's tasks and lesson chat

Status: design approved 2026-12-22. Not built yet. A "lesson" is a `topic` in code.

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
| 3 | Learn new cards, shown as at most 20 | no, marked "Optional" |

- Start opens the Flashcards or Quiz tab and begins that session.
- Only the first unfinished task has the highlighted (dark) Start button.
- Counts are what can be studied right now, the same rule as the study screen, so Start serves what the count promises. A line such as "3 more later today" sits underneath.
- "Overdue" (red tag) means due before today.
- Done (green): nothing left due and something in the lesson was reviewed today. This is approximate, since only each card's latest review is saved. Show the next due date. Done rows carry no counts.
- Nothing yet (no cards, no quiz): "Generate flashcards" and "Take a quiz".
- The 20-per-day limit is display only. The study screen does not change.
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

## Look

- Colour shows status only: grey not started or optional, amber to do today, green done, red overdue. Every status also has a text label or icon.
- Start buttons in task rows have 16px corners, everywhere they appear. Other buttons keep 8px.
- The app has no success or warning tokens yet; add them, with light and dark values. The canvas shows light only.
- Desktop only (the lesson screen has no mobile layout). Strings in English and Vietnamese.

## Not in this work

Video, mindmap or note tracking; "quiz later" (the flashcard deferred backlog: starting it needs an AI generation and leaves the page, so it stays where it is today); enforcing daily card limits; creating content from chat; chat for media, text or website lessons; mobile layout.

## Delivery

Two pull requests from `dev`, merged with a merge commit.

1. Today panel, progress bar, header.
2. Chat.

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
- Very long transcripts are searched for relevant parts instead of sent whole, to limit cost on the learner's provider.
