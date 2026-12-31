# The explaining player

Step 5 of `docs/whiteboard-guided-session.md`: the tutor's player, built on one fixed, checked sample. No AI, no endpoint,
no database change, no sound, no online lookup. Learners see nothing of it yet.

| File | What it is |
| --- | --- |
| `types.ts` | The session format: title, steps, sentences (words, source, zero or more moves) and the nine moves. |
| `engine.ts`, `wordSource.ts` | Playback as a pure reducer (`ready`, `telling`, `ended`, `whole`) and the replaceable source of word positions (a timer today; a voice later implements `WordSource`). |
| `layout.ts`, `text.ts`, `geometry.ts` | Automatic layout of a whole session: things in rows, arrows routed around things, labels placed clear of things. The AI never gives positions. |
| `scene.ts` | The board at a position: a pure function of session, layout and where playback is. |
| `camera.ts`, `tutorCamera.ts` | Where the camera looks (never below the zoom where the smallest text is 14 px; cuts instead of moving with reduced motion). |
| `SceneView.tsx`, `icons.ts`, `marks.ts` | Drawing: pop-in, arrows that draw, a token that travels, a search that lights each candidate, writing, highlighter, keep and fade. |
| `Player.tsx` | Captions, source chip, step track, pause, speed, "Next" and "Show me again", the picture that opens large and shrinks into place. It draws on the existing `components/whiteboard/Whiteboard` (see `scene` and `showTools` there), so zoom, selection and the drawing tools are the same board. |
| `samples/immune.ts` | The immune-memory session in English and Vietnamese, with all nine moves. |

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

## The final picture

When the last step ends, the same things are arranged anew for the shape of the board (`wholeLayout.ts`): closer gaps, wider
and shorter pictures, whichever width of row gives the largest picture. Nothing is dropped and the order, arrows and labels
keep the promises of the layout. The things glide there once (cut with less movement) and the arrows are drawn in again; tapping
a step brings back the step layout exactly as it was. The board also takes the room of the controls row, which is empty then.
It is made again when the board changes size or the lesson column is shown or hidden.

The learner's drawings are stored in the board coordinates of the step layout and never change by looking at the final picture:
`follow.ts` shows each one moved along with the thing it is on (the nearest one), and a drawing made or moved there is stored by
the same thing in the step layout.
