# The explaining player

Step 5 of `docs/whiteboard-guided-session.md`: the tutor's player, built on one fixed, checked sample. No AI, no endpoint,
no database change, no online lookup. It reads aloud with a voice already installed in Windows (see "The voice"). Learners see
nothing of it yet.

| File | What it is |
| --- | --- |
| `types.ts` | The session format: title, steps, sentences (words, source, zero or more moves) and the nine moves. |
| `engine.ts`, `wordSource.ts` | Playback as a pure reducer (`ready`, `telling`, `ended`, `whole`) and the replaceable source of word positions: `WordSource`, with the timer. |
| `voice.ts`, `voiceSource.ts`, `useVoice.ts` | The voice: which Windows voice to use, the mute memory, the source that follows the voice's word positions, and the hooks the player uses. |
| `readingSource.ts`, `wordTimes.ts`, `useReadingVoice.ts`, `ReadingParts.tsx` | The Dozu voice (trial only): a source over a played sound with estimated word times, the hook that makes and hands over the sound, and the button and notes. The cache and the popups are in `lib/reading-voice` and `components/reading-voice`. |
| `layout.ts`, `text.ts`, `geometry.ts` | Automatic layout of a whole session: things in rows, arrows routed around things, labels placed clear of things. The AI never gives positions. |
| `scene.ts` | The board at a position: a pure function of session, layout and where playback is. |
| `camera.ts`, `tutorCamera.ts` | Where the camera looks (never below the zoom where the smallest text is 14 px; cuts instead of moving with reduced motion). |
| `SceneView.tsx`, `icons.ts`, `marks.ts` | Drawing: pop-in, arrows that draw, a token that travels, a search that lights each candidate, writing, highlighter, keep and fade. |
| `Player.tsx` | Captions, source chip, step track, pause, speed, mute, "Next" and "Show me again", the picture that opens large and shrinks into place. It draws on the existing `components/whiteboard/Whiteboard` (see `scene` and `showTools` there), so zoom, selection and the drawing tools are the same board. |
| `autoNext.ts`, `autoNextClock.ts`, `useAutoNext.ts`, `AutoNextParts.tsx` | A step that ends without a question goes on by itself after 5 seconds. `autoNext.ts` decides (`off`, `hold` while a question may still come, `count`; pure), `autoNextClock.ts` keeps the time (no React, tested with fake timers), `useAutoNext.ts` is the hook, `AutoNextParts.tsx` is the fill on Next, the seconds for reduced motion and the wait line. See `docs/whiteboard-step-questions.md`, "A step without a question". |
| `questions.ts`, `askView.ts`, `AskTiles.tsx`, `AskLayer.tsx` | The question after a step: what may be asked (`playable`), what the page shows for the state the engine is in (`askView`), the parts as large tiles (`AskTiles`, in screen pixels) and the marks on the picture (`AskLayer`, board coordinates). `askGrid.ts` (size of the tiles), `askFrame.ts` (what to frame and dim for the help and the reason), `askMarks.ts` (which side of a part its mark goes) and `nextButton.ts` (what Next says) are pure. See `docs/whiteboard-step-questions.md`. |
| `samples/immune.ts` | The immune-memory session in English and Vietnamese, with all nine moves and a question for three of its steps. |

**Layout promises** (checked again from the result alone in `__tests__/layout.test.ts`): no two things overlap; no arrow crosses a thing it does not join; every arrow is straight lines at right angles; no label sits on a thing, on another label or on another arrow; **no arrow runs along another arrow or ends on another arrow's line** (arrows that meet a thing at the same side use different places on it, and stretches in the same direction keep a lane apart); two arrows cross at a right angle only when there is no other way, and the row width is chosen so that the sample has none.

**The session format** (`types.ts`) differs from the AI's in three ways, all for the player: a sentence has a list of moves (none, one or several); a picture move may carry the picture itself (`image`); and a search move may say it happens `inside` a box placed before it. The box is then laid out from the start with room for the things looked through (its name above, them below), and the camera looks at the box. Without `inside` the things looked through stand in a strip of their own, as before. A box with nothing inside is only as big as its name needs.

## See it

The page `/whiteboard-sample` is hidden for learners (`apps/web/src/lib/whiteboard-sample.ts`). It shows the player and the
older board samples. It is on in `next dev` of the website.

In a browser: `pnpm dev:web`, then open `http://localhost:3000/en/whiteboard-sample` (or `/vi/...`).

In the Desktop App on this computer, with Dozu closed first (it keeps one instance): the Desktop build leaves the page out,
so the app is pointed at the running dev server. In one terminal:

```powershell
pnpm dev:web
```

and, once it says "Ready", in another:

```powershell
$env:DOZU_UI_URL = 'http://localhost:3000/en/whiteboard-sample'; pnpm --filter dozu-desktop dev
```

## On a real lesson (a trial, hidden from learners)

On a lesson page, "I'm stuck here" then **Why it works** asks the learner's own AI provider for a step-by-step explanation of the
passage, and the player tells it in the lesson page's right panel (`LessonBoardPanel` shows `ExplainScreen`). The other three
kinds, "Not sure, choose for me" and "A term" are as they were, and with the trial off so is "Why it works".

**The switch** is `apps/web/src/lib/whiteboard-explain.ts`: on in local development (`next dev`) and in every
Desktop App UI built with `build:ui`, with nothing to set. Off in what learners get: the release workflow sets
`NEXT_PUBLIC_DOZU_WHITEBOARD_EXPLAIN` to `0`, and a production build of the Website leaves it unset. Do not hand out an installer packaged by hand:
it has the trial on, unless its UI was built with that `0`.

- **In the Desktop App, with real lessons** (the way that was tried): build the pages, then start the app. Close Dozu first (it keeps one instance). In PowerShell, from the repo root:

```powershell
pnpm --filter dozu-desktop build:ui
pnpm --filter dozu-desktop dev
```

  `build:ui` writes `apps/desktop/ui` (not in git) and takes a few minutes; `dev` builds the Local Service again, so the app has the explaining endpoint. To see what learners get, where "Why it works" makes a board as before, set `$env:NEXT_PUBLIC_DOZU_WHITEBOARD_EXPLAIN = '0'` before the first line. To keep the real lessons untouched, set `$env:DOZU_DATA_DIR = 'D:\some\folder'` before `dev`.
- **With `DOZU_UI_URL` and `pnpm dev:web`** the switch is on too (development), but the dev pages do not know where the Desktop App's Local Service listens (the static export is patched for that; `next dev` is not, so its API calls go to `undefined/api/...` and no lesson opens). It is good for the sample page only.
- In a browser: `pnpm dev:web` and `pnpm dev:api`, then open a lesson. The switch is on in development.

What it does: the video is paused while the tutor tells (and again whenever the tutor moves to a line of the lesson); the line of the lesson
behind the sentence is marked in the transcript (`lineAtClock`); for the final picture the lesson folds away and comes back with a step, as
on the sample page (`lessonColumn.ts`), and the learner can hide or show it; the language is the one the lesson board uses, and the voice
follows. A quiet line says it is AI-written and that closing it loses it: **nothing is stored**. Closing the panel, leaving the lesson,
pressing "I'm stuck here" again, or asking again stops the voice and the request to the provider. A board saved earlier stays saved.
The trial looks up no pictures, so the Local Service hands a sentence whose move is a picture over with no move (its words are still told, and the thing it belongs to was placed earlier); the player's own picture support and the sample page are as they were (`__tests__/withoutPictures.test.ts`). The Local Service names what the player shows by labels, not ids: the two sides of a comparison, and the things a search looks through with the one it found. Two things of one name get labels that stay apart ("blood" and "blood (2)"). A sentence of the lesson has its place written as the transcript shows it ("05:03", "1:02:03", "p. 4") once its quote is found there, whatever form the AI wrote. Not in the trial: "Explain it another way", "Say it in my own words", online pictures, saving.

## The question after a step

A step may end with a short question (`questions` prop of `Player`: one per step, from 0). It is answered by tapping a part of the board. The rules are in the pure `engine.ts` (`beat`: `sentence`, `ask`, `help`, `why`; actions `tap`, `showAnswer`, `sync`), tested in `__tests__/engine.questions.test.ts`; `askView.ts` turns the state into what the page shows. Tapping checks two ids in the page: no AI request. In the trial the Local Service writes the questions in a request of its own after the explanation, and they arrive after the steps (`explanation.questions`); a question that arrives late opens at the step that ended, without taking the focus. In the sample page they are written by hand in `samples/immune.ts` (steps 2 to 4; step 1 has none), so `/whiteboard-sample` shows every state with no AI. While a question waits the parts are tiles over the board (`AskTiles.tsx`; the picture and the learner's drawings behind are hidden and `inert`, `boardUnderTiles.ts`); in the help and the reason the camera frames what `askFrame.ts` chooses (`tutorCamera`'s `frame`, at least the least zoom of the steps) and the rest is dimmed. The drawing tools and the zoom bar (`Whiteboard`'s `showZoom`) are hidden while the question waits and for the help. A small button next to the mute button turns the questions off, remembered on this computer (`useQuestionsOn`). **The quality of questions written by an AI has not been tested.**

A step that ends without a question goes on to the next by itself 5 seconds later (`AUTO_NEXT_MS`), by doing what Next does. While a question may still come for it (`questionsEnded` of the explanation, given to `Player` as `questionsEnded`) it holds for at most 15 seconds first. Pause, Space or K, touching the board, an open voice popup or a hidden page keep it from going on; a step with a question, an explanation lost at its last step and a step waiting for the next one to be written never go on by themselves. The fill on Next, or the seconds as text with reduced motion, shows it.

## A session that is still arriving

The Local Service sends the plan first (a title and the names of the steps) and then each step as it passes its checks
(`POST /topics/:id/board/explanations/stream`, `lessonBoardService.explain`). The player takes it with `arrival` (`arrival.ts`):

- `status`: `arriving` (more may come), `complete`, or `lost` (it stopped; what came is kept and "Try again" asks for the whole explanation again, because the service cannot resume). While it is asked (`retrying`) the kept steps stay on screen with their own id, so the player stays where it is, and the button is off with "Asking again. Your steps stay here until the new ones come."; the new explanation (a new id, so the player starts it over) takes their place when its first step arrives. If that request fails before any step, the old steps stay with `retryError` shown above the player, and Try again is offered again; if it answers `words`, the learner goes to the chat. The player's callbacks (`onLitChange`, `onPhaseChange`) reach the page once per change, so a page that renders again cannot fold the lesson or pause the video a second time (`explainSignals.utils.ts`). `lostBecause` says why: `provider` (the connection was lost or the provider stopped: "Your AI provider stopped responding.") or `checks` (the provider answered, and the rest did not pass the checks of the app, error code `invalid_output`: "The rest did not pass Dozu's checks, so it is left out."). The steps that came are kept in both cases.
- **The board never moves when a step arrives.** `arrivingLayout.ts` lays steps out one after another and only adds: a new thing goes in the row where it fits, or in a new row under everything; arrows are routed around what is already placed, labels and earlier arrows included (`LayoutOptions.careful`, which also keeps arrows apart at their ends). The sample page keeps the old layout, byte for byte. The row width is chosen from the board's width alone (`arrivingRowWidth`), since it cannot be tried against steps that have not come. `__tests__/arriving.test.ts` checks, for 19 recorded sessions at every length, that each layout is the earlier one with things added, and that the layout promises hold.
- **Waiting:** Next at the end of the last ready step says the next part is not ready and goes on by itself, only because the learner pressed it (`engine.ts`, `waiting`, action `arrived`). Steps that have not come cannot be opened. "Planning" lists the planned step names. The final picture waits until the session is complete, or it was cut short and the learner reached the end of what exists.
- The recorded sessions (`__tests__/recorded/*.json`, from made-up passages, English and Vietnamese, two of them cut short) are real writer output. With the old layout, two of them (`e02`, `p-g08`) have no room for a label: an arrow of a later step runs through the label of an earlier one. `careful` fixes that.

## The final picture

When the last step ends, the same things are arranged anew for the shape of the board (`wholeLayout.ts`): closer gaps, wider
and shorter pictures, whichever width of row gives the largest picture. Nothing is dropped and the order, arrows and labels
keep the promises of the layout. The things glide there once (cut with less movement) and the arrows are drawn in again; tapping
a step brings back the step layout exactly as it was. The board also takes the room of the controls row, which is empty then.
It is made again when the board changes size or the lesson column is shown or hidden.

The learner's drawings are stored in the board coordinates of the step layout and never change by looking at the final picture:
`follow.ts` shows each one moved along with the thing it is on (the nearest one), and a drawing made or moved there is stored by
the same thing in the step layout.

## The voice

The player reads each sentence aloud with a voice already installed in Windows (the browser's `speechSynthesis`). No AI request, no download, nothing is sent anywhere. The page passes the language of the session (`voiceLang`, `en` or `vi`).

- **Which voice** (`pickVoice`): one for the language of the session (the first part of the tag: `en_US` and `en-US` are both `en`) that runs on this computer (`localService`; other voices send the text to a server), preferring the one Windows uses by default. With none, there is no voice and no sound: a voice of another language would read the words wrongly. The list of voices is empty at first and fills a few ms later, so it is awaited for up to 1.5 s and followed afterwards (`voiceschanged`).
- **No voice for the language:** no mute button, everything runs on the timer as before, and the start card says so in one line. A session that is still arriving has no start card, so it says it on the planning card and then quietly over the top of the board while it is told (`noVoiceNote`); a learner who has a voice, muted or not, never sees it. The line is not shown until the wait is over.
- **Mute:** a round button after the speed button, while the tutor tells and when a step has ended. The voice is on at first; the choice is kept on this computer (`localStorage`, for both languages; a blocked storage only means it is not kept). Muting stops the sound at once and the timer goes on from the same word; turning it on goes on with the voice from the word being said. Nothing jumps and no drawing starts again.
- **Words follow the voice:** the voice's `boundary` events (`charIndex`) become the number of words shown, counted the way `wordsOf` splits. A sentence resumed after a pause, a change of speed or the voice turned on starts at the beginning of the word being said. It ends when the voice has ended and the board has had its `settleMs` after the last word, whichever is later (the voice's silent tail counts as part of that time). With reduced motion all words show at once and the voice still reads.
- **It never gets stuck:** if the voice does not start (2.5 s), fails, says nothing for 3 s, never ends, or ends at once without a word, the timer goes on from the same word (and what is left of the board's time). After two sentences in a row let down, the voice is not asked again until the learner turns it on or a new step begins (`retry()`); a sentence read well also clears the count. What an old, stopped utterance says is ignored.
- **Starting again in the middle of a sentence** (a pause, a new speed, mute and unmute) goes on from what the voice itself did, which the source remembers for the sentence: from the word it was saying (also with reduced motion, where all words are shown from the start), and, once it has said the sentence to its end, with no speech at all, only the rest of the board's time (the time of a pause does not count). A job that starts at word 0 is a new sentence and forgets all of this.
- **Silence:** pause, the end of a step, Next, "Show me again", jumping to a step, the final picture, leaving the page and closing the player all stop the voice, so two sentences are never heard at once.
- **Screen readers:** while the voice reads, the sentence is not also announced through the live region; the end of a step is, and so is a sentence the voice let down. Muted, or with no voice, announcements are as they were.

## The Dozu voice (trial only)

With `isWhiteboardExplainEnabled()` on, the player tries the Dozu voice first, then the Windows voice, then the timer. The plan is in `docs/whiteboard-reading-voice.md`; this is what the player does.

- **Sound** comes from the Local Service (`/api/v1/reading-voice/speech`), one sentence at a time, into `lib/reading-voice/speechCache.ts`, which also makes the next sentences and the first of the next step ahead of time and never twice. A sentence needed now goes before one needed later; Next, close and mute drop what is not needed. What is made is decided by `speechAhead.ts` from the engine's state: a sentence and the next one; for a step with a question, the question after its last sentence, then the reason and the sentence that helps (the likely miss) while it waits, the reason after a wrong tap, and the first sentence of the next step after the reason. Without questions it is exactly the sentence and the next one. A voice that let a sentence down is remembered per thing told (`toldKey`), since the question, the help and the reason share the sentence number of the step's last sentence.
- **Words** are estimated: each word costs its spoken letters plus a little, with a pause after punctuation, shared over the length of the sound (`wordTimes.ts`). The service says the spoken length of each word (`X-Speech-Weights`) because it spells numbers out. Captions keep the original words. The estimate can be a little off a word's true time; a sentence still ends when its sound ends.
- **Same guarantees as the Windows voice** in `readingSource.ts`: pause and resume, speed with the pitch kept, mute and unmute from the word reached, `settleMs`, reduced motion, never two sounds, never stuck (2.5 s to start, 3 s of silence, 8 s late, 15 s for the first sentence). A sentence let down goes on from the same word with the next voice; after two in a row the rest of this explanation uses the next voice and the player says so once. A new explanation tries the Dozu voice again.
- **While the first sentence is made** the speaker button shows a spinner, and no caption runs ahead of the sound.
- **Get a voice** (a pill, only when nothing reads the language) opens the popups. The explanation pauses while a popup is open and goes on when it closes. The download is the Local Service's and goes on with the popup or the page closed; the pill shows its percent. When it is done a note at the top left of the board says so for 15 s and moves nothing.
- **The choice** of voice (F1, F2, M1, M2) is kept in `localStorage` next to the mute memory.
