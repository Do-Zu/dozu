# Prototype: the UI as a Next static export inside Electron

**Question:** Can `apps/web` run as a Next static export (`output: 'export'`) loaded from files by Electron, instead of behind a Next server?

**Verdict: go.** The desktop build passed 17 of 17 scripted checks. Decision recorded in `docs/adr/0009-ui-is-a-static-export-served-by-electron.md`; the Next standalone server stays as the fallback. Estimated rework for the real implementation: about 3 to 5 developer days of UI-host work, excluding backend and auth.

Setup: Windows 11 developer machine (not a clean VM), Electron ^33.2.0 as a local dev dependency of the prototype. `apps/web` was not edited: `build.cjs` copies it into `.stage/`, patches the copy, builds there, and writes `out/<scope>/`. The backend is a mock API on fixed port 4000 and a stub user seeded in `localStorage`; there is no real identity or backend in the loop.

**Reproduced** on 2026-12-06 from a fresh worktree, by a second run that did not produce the original logs (Node 22.22.0, pnpm 10.28.2, Electron 33.4.11): `node build.cjs desktop` exit 0, 291 files, 55 HTML, 22.1 MB, `next build` 63.9 s; `--check` 17/17 passed; sweep evidence identical (26 pages, 0 bad, 0 hydration errors, same console errors).

## 1. How it works

- **Build.** `node build.cjs desktop` drops the pages that do not ship (58 `page.tsx`, per `feature-inventory.md`), applies the patches in section 4, and exports 291 files (55 HTML, 22.1 MB) in about 55 s. `node build.cjs all` keeps every page (653 files, 171 HTML, 39.6 MB, about 70 s) to measure what breaks.
- **Serving.** The Electron main process registers an `app://` protocol (`app://dozu/...`) and serves files from the export. There is no Next server, no port and no standalone dependency tracing.
- **Dynamic routes.** A segment with a page (`topics/[topicId]`, `quiz/[quizId]/history/[historyId]`, ...) gets a server `layout.tsx` exporting `generateStaticParams() { return [{ topicId: '_' }] }` and `dynamicParams = false`. Pages are `'use client'` and cannot export it; a layout can. If the segment already has a layout it is renamed and wrapped. The export then holds `en/topics/_.html`, `en/topics/_.txt` (the RSC payload) and `en/topics/_/settings/anki.html`.
- **Shell fallback.** At startup the protocol handler scans the export for files with a `_` path segment and builds one regex per shell, fewest wildcards first. `/en/topics/42` and `/en/topics/42.txt?_rsc=...` fall back to the matching shell. Real files win over shells; path traversal is rejected.
- **Route params.** `useParams()` returns `_` on a shell, so a shim (`overlay/desktop-route-params.tsx`) reads ids from `usePathname()`. The first attempt used `window.location` and failed `router.push('/en/topics/43')`, because `window.location` is stale during client navigation.
- **Locale.** `middleware.ts` does not run in an export, so the handler replaces it: it redirects (307) `/` and any path whose first segment is not a locale to `/<locale>/...`. The prototype uses the last locale served as the preference.
- **Images.** `images.unoptimized: true`. No `/_next/image` URL is produced.

## 2. Checks (`main.cjs --check`, `logs/check-desktop.json`)

`npx electron . --scope=desktop --check` prints `[check] done: 17/17 passed`.

| # | Check | Result |
|---|---|---|
| 1 | `/` redirects to default locale | `app://dozu/en/home` |
| 2 | Locale-less `/home` redirects | `app://dozu/en/home` |
| 3 | `next/image` static import renders | `_next/static/media/icon.9bbcbbf4.png`, naturalWidth 1212 |
| 4 | `next/image` of a `/public` file renders | `app://dozu/proto-logo.png`, 1212 |
| 5 | `next/image` remote URL renders | Cloudinary URL used as is, 1212 (needs internet) |
| 6 | No `/_next/image` optimizer URL | none on `/en/proto` |
| 7 | Deep link `/en/topics/42`, cold load | URL kept; API saw `GET /api/topics/42` |
| 8 | Same, after `webContents.reload()` | URL kept; `GET /api/topics/42`, `GET /api/mindmap/42` |
| 9 | Deep link `/vi/topics/42`, cold load | pass |
| 10 | Same, after reload | pass |
| 11 | `/en/quiz/7/history/9` (two ids) | loads |
| 12 | Real `LanguageSwitcher`, real mouse events, "Tiếng Việt" | `app://dozu/vi/proto`, `useLocale()` is `vi` |
| 13 | Refresh after the switch | stays on `vi` |
| 14 | `router.push('/en/topics/43')` | reaches the API with id 43 |
| 15 | `router.push('/progress')` (locale-less) | redirected to `/en/progress` |
| 16 | Sweep of 26 exported pages | 0 not found, 0 "Application error"; also recorded: 0 hydration errors (React #418, #423, #425) |
| 17 | Dropped page `/en/auth/login` | serves the app's 404 page |

Caveat on what "pass" means: checks 7 to 15 fail on a wrong final URL, a "not found" or `Invalid topicId` page, or the API never seeing the id. Check 16 fails only on a "not found", "Application error" or `Invalid topicId` page; hydration errors and console errors are recorded as evidence but do not fail it. All 26 swept pages logged a console error, `Cannot destructure property 'plan' of 'e' as it is null`, which looks like the stub user having no `plan` rather than an export problem; one page also logged `quizId or type is missing`. Neither was investigated, and both need a real backend to judge.

## 3. Measurements

| | `desktop` scope | `all` scope |
|---|---|---|
| `next build` time (3 runs) | 54.6 to 55.6 s | 69.1 to 70.5 s |
| Export | 291 files, 55 HTML, 22.1 MB | 653 files, 171 HTML, 39.6 MB |
| Route files dropped | 58 `page.tsx` | 0 |
| Pages that failed to export | 0 | 0 |
| Checks passed | 17 / 17 | 16 / 17 |

**`all` scope (84 pages swept):** 2 bad pages, `/en/class-based/5/topics/5` and the teacher twin, because the shim has no pattern for those nested ids; 19 pages with hydration error #418 (18 admin pages and `/welcome`). None of those ship. This shows the placeholder-shell approach is not hydration-safe for a page that renders differently on server and client; the shipped set has none, so **any page added to the shipped set must be re-swept.**

## 4. What had to change (desktop scope / all scope)

| Category | Desktop | All |
|---|---|---|
| `useParams` swapped for the shim | 12 files, 12 calls | 33 files, 34 calls |
| Dynamic segments needing `generateStaticParams` | 10 layouts plus `[locale]` | 26 |
| `middleware.ts` | 1 file removed; handler redirect replaces it | same |
| `next/image` | 1 config line; 0 of the 12 component files edited | same |
| Server-only API | 1 file: `'use server'` removed from `src/i18n/messages.ts` | same |
| Route handlers | none exist | none |
| Rewrites | 1 (`/api/proxy`) dropped; no call sites found | same |
| Browser-only module evaluated at import | 1 file: `RecordTab` lazy-loaded in `home/components/actions/MediaModal.tsx` | same |
| `next.config.js` | 1 override | same |

In `apps/web` the same edits would sit behind `DOZU_TARGET=desktop` (or a separate Next config): `output: 'export'`, `images.unoptimized`, no rewrites; delete `middleware.ts` for the desktop build only; the layouts; one `useParams` hook; the `messages.ts` and `MediaModal.tsx` fixes.

### Failures met on the way to a green build

- **Naive export** (`output: 'export'` only, `stats-naive.json`, exit 1): `Page "/[locale]/admin/teacher-requests/pending" is missing "generateStaticParams()"`. Next stops at the first dynamic page without it.
- **Dropping pages leaves dangling imports.** `payment/index.ts` re-exports `./page`, a type error. The prototype sets `typescript.ignoreBuildErrors`; `tsc --noEmit` on the desktop stage shows 14 errors: this 1, plus 13 from the shim itself (named regex groups need ES2018; a real shim should use `new RegExp`).
- **Prerender crash `ReferenceError: Worker is not defined`** on `/en/home` and `/vi/home`: `react-media-recorder` (via `RecordTab`) creates a `Worker` at import time. Fixed with `next/dynamic(..., { ssr: false })` in `MediaModal.tsx`. A non-fatal `localStorage is not defined` from a module-level class in the mindmap/topic code is still logged during prerender.
- **`next/font/google`** compiles, but downloads the font at build time, so the build needs internet.

## 5. Open problems

- **Identity and API.** The real backend must allow CORS origin `app://dozu`. `NEXT_PUBLIC_API_URL` is baked in at build time and must become a runtime value (preload or runtime config), because the port is chosen at launch. `ImportPanel` calls relative `/api/content/upload/*`, which now resolves to `app://dozu/api/...` and 404s.
- **Locale preference** is "last locale served", not a stored setting. A real build should read the Learner's stored preference.
- **Offline use.** Remote Cloudinary and Unsplash images, the Google font download at build time, and `//unpkg.com/...pdf.worker.min.mjs` in `CustomPDFViewer.tsx` and `FileSheet.tsx` are online dependencies. Under `app://` the unpkg URL resolves to `app://unpkg.com/...`; `public/pdf.worker.min.mjs` already exists to use instead.
- **Packaging not proven:** asar or packaged layout, code signing, and a packaged launch.
- **Hydration** on pages that render differently on server and client (see section 3).

## 6. Estimated rework: about 3 to 5 developer days

| Work | Days |
|---|---|
| Config selection behind `DOZU_TARGET=desktop`, with the `[locale]` and dynamic layouts | 0.5 |
| About 10 layouts, the `useParams` swap and hook, the `messages.ts` and `MediaModal.tsx` fixes | 1 |
| Protocol handler as a tested module (shell fallback, stored-locale redirect, 404, CSP) | 1 |
| Dropping non-shipping pages cleanly (barrels like `payment/index.ts`) and the build-time font download | 1 |
| Runtime API base, CORS origin, bundling images and the PDF worker for offline | 1 to 1.5 |

## What would push us back to the standalone server

- A shipped page needs server rendering.
- The shell approach produces hydration errors on a real shipped page.
- A Next upgrade changes the export or RSC payload paths the handler relies on.

## Files

`build.cjs`, `main.cjs`, `overlay/desktop-route-params.tsx`, `overlay/proto/page.tsx`, `overlay/proto-logo.png`, `package.json`, `package-lock.json`. `.stage/`, `out/`, `node_modules/`, `dist/` and `logs/` are git-ignored (the working folder was 3.2 GB), so the numbers above are the record of the run.

To re-run: `pnpm install --filter dozu-ui-service --frozen-lockfile --ignore-scripts` at the repo root (the build links `apps/web/node_modules`), then in this folder `npm install`, `node build.cjs desktop`, `npx electron . --scope=desktop --check`. `--ignore-scripts` matters: `apps/web` has `"prepare": "husky install"`, which sets `core.hooksPath` in the git config shared by every worktree, and the build works without any lifecycle script. The build needs internet for the Google font, and `--check` needs it for the remote-image check.
