# Settings and AI Providers redesign

Branch: `claude/settings-ai-providers-redesign` (cut from `dev`). Commit on this branch only.

## Goal and scope

Replace today's two navigation columns and logo-only header with one sidebar, show Settings as tabs, and rebuild the AI Providers page: one "In use" card, a list of the other Providers, a Manage side panel and a two-pane add dialog.

In scope:

- The app shell (`DefaultLayout`, sidebar, header). It is shared, so every page with the sidebar changes.
- The Settings frame (`app/[locale]/setting/layout.tsx`) and tabs.
- `app/[locale]/setting/providers/`.

Out of scope:

- The content of the Profile and Schedule tabs (only their outer frame changes).
- Global theme tokens (`styles/theme.css`, the `borderRadius` entries in `tailwind.config.ts`) and the look of other pages.
- The Local Service API. No change is needed: `PATCH /api/ai/connections/:id` and `useProviderConnections().update` already cover rename, replace key and edit address. A `PATCH` with a new `apiKey` also repairs a `secret_missing` connection.

## Design reference

Claude Design canvas: https://claude.ai/artifact/1UL1HPJKPDto2fwKFdvAD3 (accepted as published, no later hand edits).

| Board | Shows |
| --- | --- |
| Prototype (`Main`) | The accepted layout, clickable. Option A: tabs |
| Manage provider, Remove confirmation | Side panel and confirm dialog |
| Add: API key / Copilot / local address | The three forms of the add dialog |
| Empty state, Collapsed sidebar, Light theme | As named |
| States | Needs re-entering, sign in again, no model, test failed, model list errors, encryption unavailable, load error, loading, toasts |
| Narrow window, Narrow window menu open | Below 768px |

Ignore "Option B: settings panel" (rejected) and the hand-made "Desktop" board. Everything needed to build is written below.

## Decisions taken

- Navigation is option A: one sidebar, Settings as tabs. No second column, no header band.
- The sidebar opens expanded and remembers the Learner's toggle.
- "Library" is dropped (it opened the same page as Home).
- The Pomodoro timer goes to the sidebar bottom (see open question 1).
- A visible menu button below 768px.
- Fix the sidebar's active item, broken by the locale prefix.
- Providers: "In use" card, "Other providers" list, Manage side panel (rename, replace key, edit address, test, manage usage, remove), two-pane add dialog.
- The larger radius applies to the redesigned surfaces only.
- New strings go in `en` and `vi`. Reuse the primitives in `components/ui`. Never show data the app does not have (no usage, cost or last-tested time).

## Open questions

Each has a default so building can start. Only question 1 blocks a step (1.6).

1. **The Pomodoro has nothing to move.** The header widget never shows today: `useActivePomodoro` turns it on only while a flashcard view is mounted, those views exist only on topic pages, and topic pages have no header. The only visible timer is the one in the topic workspace toolbar, and it stops when the Learner leaves the topic. A sidebar card therefore means new behaviour: the timer keeps running across pages. Default: do step 1.6 only after the user says yes. Without it, delete the dead header code and leave the topic toolbar timer as it is.
2. **Skip and Reset.** The design shows both. The timer offers Reset during focus and Skip during a break. Default: keep the app's rule.
3. **ChatGPT.** The design lists only GitHub Copilot under sign-in. The app has a ChatGPT preset but does not offer it today. Default: keep the list driven by `useSignInKinds`, so ChatGPT appears only if it is ever offered.
4. **Narrow add dialog.** Not drawn. Default: full screen, the Provider list on top (scrolls, about 200px), the form below, footer fixed.
5. **No default Provider.** Not drawn. Default: no "In use" card; every Provider is in the list, headed "Providers".
6. **Packages.** The design shows one "New package" row. The app has a package tree. Default: keep the tree under the "Packages" label; in the collapsed rail show one icon that expands the sidebar.
7. **Topic pages.** An expanded-by-default sidebar takes 232px from the topic workspace, which today starts with a 48px rail. Default: follow the decision (one remembered setting for all pages).

## Design values

### Colour, type and radius

Use theme classes, not the board's hex values; they are the same tokens. Status pills and notes: `bg-success-soft text-success-soft-foreground`, `bg-warning-soft text-warning-soft-foreground`, `bg-destructive-soft text-destructive-soft-foreground`. Keep the app's fonts. Body text 14px.

| Element | Radius | Class |
| --- | --- | --- |
| Buttons with text | pill (24px) | `rounded-3xl` (`size="sm"` resets to `rounded-md`, so pass it again) |
| Inputs, selects, cards, list container, alerts, code box, toasts, Pomodoro card | 16px | `rounded-2xl` |
| Sidebar items, add-dialog list rows, tab top corners, collapsed Pomodoro button | 12px | `rounded-xl` |
| Icon buttons, monograms | 10px (24px monograms: 8px) | `rounded-[10px]` |
| Dialogs | 20px | `rounded-[20px]` / `sm:rounded-[20px]` |
| Badges, dots, switch, avatar, skeleton bars | full | `rounded-full` |
| Side panel, mobile sheet | 0 (flush) | |

Skeleton blocks: 44px square 10px radius, 40px tall 12px. Nothing may end up less round than the table says. The list container clips its rows (`overflow-hidden`).

Sizes: button 40px tall, 16px side padding; small button 36px / 12px; icon button 36x36; input and select 40px; monogram 36x36, 13px semibold (44x44, 15px on the "In use" card); pill 12px semibold, padding 2px 10px.

### Sidebar

Expanded 232px, collapsed 64px (set `--sidebar-width` and `--sidebar-width-icon` in `SidebarProvider`'s `style`; do not edit the defaults in `ui/sidebar.tsx`). Page background, right border, padding 12px (collapsed 12px 10px), 4px gap.

Top to bottom:

1. 44px row: owl logo 32px (`app/icon.png`), "Dozu" 18px bold (links to `ROUTES.HOME`), Toggle Sidebar icon button. Collapsed: logo centred, then the toggle as its own item.
2. Home, Progress, Calendar.
3. "Packages" label (12px semibold muted, 20px top margin) and the package tree. Collapsed: one icon.
4. Spacer. Admin group for the `admin` role stays, above the spacer.
5. Pomodoro (step 1.6).
6. Feedback, Settings.
7. Top border, user row 44px: `UserMenu` avatar 28px, name, chevron.

Items: 40px tall, 10px side padding, 10px gap, 18px icon, weight 500. Current item: `bg-primary text-primary-foreground` semibold. Hover: `bg-muted`. Collapsed items are centred icons with a tooltip. The "© Dozu" footer and the "Navigation" / "Tools" headings go.

The sidebar tokens `--sidebar-background` and `--sidebar-foreground` are commented out in `globals.css`, so `bg-sidebar` paints nothing and the mobile sheet would be see-through. Set `bg-background` on the sidebar and the sheet, and use `muted` / `primary` for item states instead of `sidebar-accent` (it has no dark value).

Settings is current on every `/setting/*` path.

### Below 768px

60px top bar with a bottom border: 44x44 menu button (`aria-label` "Menu"), logo 28px, "Dozu". Only on pages that have the sidebar. The menu is the existing sheet, 288px from the left, expanded content with a close button; it closes after navigating. Page padding 16px, gap 16px.

### Settings frame

Content column: `max-width: 928px`, centred, padding 32px 24px 48px, 24px gap; the main area scrolls. `h1` "Settings" 24px semibold (22px narrow), then tabs Profile, Schedule, AI Providers: links, 40px tall, 24px apart (20px narrow), 2px underline and semibold on the current one, muted otherwise, one border under the row. Use `<nav aria-label="Settings">` with `aria-current="page"`.

### Providers page

Header: `h2` "AI Providers" 20px semibold, subtitle (existing) max 560px; primary "+ Add a provider" at the right, hidden in the empty state. Narrow: the button is full width, 44px, below the subtitle.

**In use card** (`section aria-label="In use"`): padding 20/24/24, gap 16px. Label "In use" 12px semibold muted. Row: 44px monogram; name 18px semibold; meta 13px muted; status pill; small outline "Manage". Below: "Model" label and select, max 360px. With no model: "Choose a model to start using this provider." in warning colour.

**Other providers**: `h3` 14px semibold; one bordered card, rows divided by borders, padding 14px 16px, gap 12px: monogram; name (semibold) and meta (13px muted); 170px column with the model (or "No model yet") above the status pill; 220px actions, right aligned: secondary small "Use" (no model: "Choose a model", opens the panel) and outline small "Manage". Narrow: stacked, full-width buttons.

"Use" calls `select(id, selectedModel)` and shows "Now using {model}." Choosing a model in either select does the same: it makes that Provider the default.

**Meta line**: kind name, then ` · Key …a1b2` (API key), ` · No key · Address {url}` (local), or ` · Signed in`.

**Monograms**: copilot `Co`, openai `Op`, anthropic `An`, google `Gg`, openrouter `Or`, ollama `Ol`, lmstudio `LM`, llamacpp `ll`, openai-compatible `Ot`, chatgpt `Ch`, unknown kind: first two letters.

**Status pill**, first match wins (`connections` and `modelsByConnection[id]`):

| Condition | Pill | Extra |
| --- | --- | --- |
| `secret_missing`, API key | warning "Needs re-entering" | Small "Replace key" (opens the panel in key editing). Line: "The saved key can no longer be read on this computer. Enter it again." |
| `secret_missing`, sign-in | warning "Sign in again" | "Dozu is no longer signed in here. Remove this provider and add it again." |
| entry has `error` | error "Models not listed" | "Could not list the models: {message}" |
| entry has no models | neutral "No model yet" | Local runner: "No models found. Pull a model in Ollama/LM Studio first." Else "No models found for this provider." |
| entry has models | success "Connected · N models" | |
| no entry (listing failed) | none | Never claim "Connected" |

Keep the saved model in the select even when the list no longer has it (as `ModelPicker` does).

**Empty state**: card, padding 24px, `h3` 18px "Connect an AI provider", "Dozu uses the AI provider you choose. Pick one to get started.", groups "Sign in with your account" (only when `useSignInKinds` returns any), "Use an API key", "Use a model on this computer", each a wrap of outline buttons that open the dialog with that Provider selected.

**Encryption unavailable**: existing banner above the content; API key buttons disabled, local ones enabled.

**Loading**: skeletons in the shape of the header, card and two rows. **Load error**: "Could not load your AI providers." and "Try again".

**Toasts**: existing strings ("Now using {model}.", "{provider} is connected. Choose a model to start using it.", "{label} was removed.") through the global toaster; only pass `className="rounded-2xl"`.

### Manage side panel

`Sheet` from the right, 440px (full width below that), flush corners, no padding of its own.

- Header (20px 24px, bottom border): monogram, name 18px semibold, kind name 13px muted (hidden when equal to the name), close button.
- Body (scrolls, 20px 24px, 20px gap):
  - **Name**: input and outline "Save", disabled while unchanged or blank.
  - **Model**: select, help "Choosing a model makes this the provider Dozu uses."
  - **API key** (`api-key`): "Key …a1b2" and small outline "Replace key". Editing: password input "Paste your key", help "Stored encrypted on this computer. It is never shown again. The new key is tested before it is saved.", ghost "Cancel", primary "Save" (disabled while empty). Error under it: "Could not save: {message}".
  - **Address** (`none`): the address and small outline "Edit address". Editing: URL input, help "The address of the server, for example http://localhost:11434/v1", "API key (optional)" input, Cancel / Save. If the connection has a stored key, the service requires it again when the address changes; show its error.
  - **Sign-in** (`oauth`): "Signed in" and the "Manage usage" link when the preset has `manageUsageUrl`.
  - Secondary "Test connection" (tests the saved address and key), result line: success "Connected. N models found." or "Test failed: {message}" (existing `card.testOk` / `card.testFailed`).
- Footer (16px 24px, top border): outline button with destructive text, "Remove provider".

A saved blank field is not sent, so an optional key cannot be removed here. Do not offer it.

`useProviderConnections().refresh()` sets `loading`, which would replace the page with skeletons and close the panel. After saving a key or address, reload the models without setting `loading` (add that to the hook), and keep the panel and dialogs outside the loading branch.

**Remove confirm**: 480px, padding 24px, "Remove {label}?", the existing text per auth type, outline "Cancel", destructive "Remove".

### Add dialog

760px wide, `p-0`, 20px radius, `max-h: calc(100vh - 32px)`. Header (20/24/16, bottom border): "Add an AI provider", "Choose the provider you want to connect.", close. Body 560px tall (shrinks and scrolls in short windows; the desktop window opens at 1280x860). Footer (14px 24px, top border), right aligned.

- Left, 256px, right border, padding 16px 12px: three group headings (12px semibold muted) and rows 36px, `aria-pressed`, 24px monogram and name; pressed row `bg-muted` semibold. Sign in: GitHub Copilot (and ChatGPT). API key: OpenAI, Anthropic, Google Gemini, OpenRouter. This computer: Ollama, LM Studio, llama.cpp, Other OpenAI-compatible. Opens on the first enabled row. API key rows are disabled without secret storage.
- Right, padding 16px 24px, 14px gap, scrolls: `h3` provider name 16px semibold; "Enter the details for {provider}."; "Name" (placeholder = provider name); hint; warning note (`bg-warning-soft`, Google and Copilot); "API key" with "Stored encrypted on this computer. It is never shown again.", or "Address" with its help and "API key (optional)"; switch "Use this provider by default" (only when connections exist); test result ("Connected. N models found.", "Models found", up to 6 and "and N more"; or "Test failed: {message}").
- Sign-in waiting box (card, 14px 16px): "Waiting for you in your browser...", "Enter this code on the page that opened. It has been copied for you.", code in 28px semibold mono with wide tracking, the link.
- Footer: "Cancel" ("Cancel sign-in" while waiting); then "Test connection" (secondary) and "Save", disabled until the form is complete, or "Continue with {provider}" for sign-in. No Back button.

Choosing another row clears the form and results and cancels a running sign-in. Closing the dialog cancels it too (as today).

### Strings

Existing keys in `providers.json` cover most text. New or changed:

| Key | en | vi |
| --- | --- | --- |
| `sidebar.main` | Main | Chính |
| `sidebar.home` | Home | Trang chủ |
| `sidebar.progress` | Progress | Tiến độ |
| `sidebar.calendar` | Calendar | Lịch |
| `sidebar.packages` | Packages | Gói |
| `sidebar.feedback` | Feedback | Phản hồi |
| `sidebar.settings` | Settings | Cài đặt |
| `sidebar.admin` | Admin | Quản trị |
| `sidebar.toggle` | Toggle Sidebar | Ẩn/hiện thanh bên |
| `sidebar.menu` | Menu | Menu |
| `sidebar.close` | Close | Đóng |
| `settings.title` | Settings | Cài đặt |
| `settings.profile` | Profile | Hồ sơ |
| `settings.schedule` | Schedule | Lịch học |
| `providers.inUse` | In use | Đang dùng |
| `providers.otherProviders` | Other providers | Nhà cung cấp khác |
| `providers.allProviders` | Providers | Nhà cung cấp |
| `providers.row.manage` | Manage | Quản lý |
| `providers.row.manageNamed` | Manage {label} | Quản lý {label} |
| `providers.row.use` | Use | Dùng |
| `providers.row.useNamed` | Use {label} | Dùng {label} |
| `providers.row.noModelYet` | No model yet | Chưa chọn mô hình |
| `providers.status.connected` | Connected · {count, plural, one {# model} other {# models}} | Đã kết nối · {count} mô hình |
| `providers.status.modelsNotListed` | Models not listed | Không lấy được mô hình |
| `providers.card.needsReenteringHelp` (changed) | The saved key can no longer be read on this computer. Enter it again. | Không còn đọc được khóa đã lưu trên máy tính này. Hãy nhập lại khóa. |
| `providers.panel.title` | Manage provider | Quản lý nhà cung cấp |
| `providers.panel.modelHelp` | Choosing a model makes this the provider Dozu uses. | Chọn mô hình sẽ đặt đây là nhà cung cấp Dozu dùng. |
| `providers.panel.replaceKey` | Replace key | Thay khóa |
| `providers.panel.keyHelp` | Stored encrypted on this computer. It is never shown again. The new key is tested before it is saved. | Khóa được mã hóa và lưu trên máy tính này, không bao giờ hiển thị lại. Khóa mới được kiểm tra trước khi lưu. |
| `providers.panel.editAddress` | Edit address | Sửa địa chỉ |
| `providers.panel.remove` | Remove provider | Xóa nhà cung cấp |
| `pomodoro.timer.pause` (step 1.6) | Pause | Tạm dừng |
| `pomodoro.timer.resume` (step 1.6) | Resume | Tiếp tục |

Register new message files in `i18n/messages.ts`. Remove keys that nothing uses once the old components are gone.

## Rules for every step

- One step, one commit, app working afterwards. Do the steps in order.
- Tests are `apps/web/src/**/__tests__/**/*.test.ts` (node environment, no `.tsx`, no DOM testing library). Put logic in pure functions; render components with `renderToStaticMarkup` and `createElement`, mocking `next-intl` as `home.desktop.test.ts` does.
- Before committing: `pnpm --filter dozu-ui-service typecheck`, `lint`, `test`, and a look in the running app in both themes.
- Glossary words in text and code: Learner, Provider, Provider Connection, Desktop App, Local Service.

Paths below are under `apps/web/src` unless they start with `apps/` or `messages/` (which is `apps/web/messages`).

## Steps

### Chunk 1: shell and Settings tabs

**1.1 `fix(web): highlight the current page in the sidebar`**
Add `isActiveRoute(pathname, url)` (strips the locale prefix; matches the path or a child of it; Settings matches `/setting/*`). Use it for every item. Remove "Library".
Files: `components/side-bar/SideBar.tsx`, `components/side-bar/activeRoute.ts`.
Test: `en`, `vi`, nested path, `/home` against `/homework`, settings subpages.

**1.2 `feat(web): translate the sidebar`**
Files: `components/side-bar/SideBar.tsx`, `messages/{en,vi}/sidebar.json`, `i18n/messages.ts`.
Test: both files have the same keys.

**1.3 `feat(web): open the sidebar by default and remember the toggle`**
Control `SidebarProvider` with `open` / `onOpenChange`; default `true`; store in `localStorage`. The existing `sidebar_state` cookie is written but never read, and cookies are unreliable on the Desktop App's `app://` origin. Read storage in an effect (the static export renders the default first).
Files: `layouts/DefaultLayout.tsx`, `components/side-bar/sidebarState.ts`.
Test: parse and save helper (missing, `true`, `false`, garbage, storage that throws).

**1.4 `feat(web): replace the header band with the sidebar and a menu button`**
Add the logo row to the sidebar and the top bar below 768px (`SidebarTrigger` shows the wrong icon and size there; use a button calling `toggleSidebar`). Close the sheet on navigation. Delete the header and its flag. Make the shell a full-height flex column so `main` takes what is left under the top bar. Then fix the heights that assumed otherwise: `TopicWorkspace.tsx` `h-screen` to `h-full`; drop the `--header-height` subtraction in `components/errors/DataStatus.tsx` and the unused header variables in `styles/globals.css`.
Files: `layouts/DefaultLayout.tsx`, `layouts/components/Header.tsx` (delete), `components/toolbar/Navbar.tsx` (delete), `components/side-bar/{SideBar,MobileTopBar}.tsx`, `configs/layout/{list.config,layoutConfig,types}.ts`, the three files above. Keep the Pomodoro component and its Redux slice.
Test: `getLayoutSettings` for a topic, settings and welcome path; top bar markup has the labelled button.

**1.5 `feat(web): restyle the sidebar`**
Sizes, order, active style, radius, background and collapsed rail from "Sidebar" above. `SidebarMenuButton` forces `!size-8` when collapsed; override with `!size-10`.
Files: `components/side-bar/SideBar.tsx`, `components/toolbar/UserMenu.tsx` (trigger only), `layouts/DefaultLayout.tsx` (width variables).
Test: static render shows Home, Progress, Calendar, Feedback, Settings, no Library.

**1.6 `feat(web): keep the Pomodoro running in the sidebar`** (only after open question 1 is answered yes)
Move the timer state, interval, session switching and sounds out of `components/pomodoro/Pomodoro.tsx` into a provider mounted in `DefaultLayout`, outside the sidebar (the collapsed rail and the mobile sheet remount their content). The toolbar timer and a new `SidebarPomodoro` both read it. Card shows only while a session is running or paused: "Pomodoro" 12px muted, time 22px semibold tabular, Pause/Resume and Reset (Skip during a break); padding 10px 12px. Collapsed: a button with the timer icon and time (11px) that expands the sidebar. This is the riskiest step; if it grows, split the state move from the card.
Files: `components/pomodoro/{Pomodoro.tsx,PomodoroTimerProvider.tsx,timer.ts}`, `components/side-bar/{SideBar,SidebarPomodoro}.tsx`, `layouts/DefaultLayout.tsx`, `hooks/useActivePomodoro.tsx` and the slice (delete if unused), `messages/{en,vi}/pomodoro.json`.
Test: the pure reducer in `timer.ts` (tick, pause, completion into break, skip, reset, stopwatch).

**1.7 `feat(web): show Settings as tabs`**
New frame and tabs; delete `SettingSidebar` and its `bg-gray-100` column. Remove the "Profile Settings" wrapper heading and the outer cards of the Profile and Schedule pages; leave their content alone. Keep the `TooltipProvider`.
Files: `app/[locale]/setting/layout.tsx`, `setting/components/SettingsTabs.tsx` (new), `SettingSidebar.tsx` (delete), `setting/profile/page.tsx`, `setting/schedule-setup/page.tsx`, `messages/{en,vi}/settings.json`, `i18n/messages.ts`.
Test: static render marks the right tab for `/en/setting/providers` and `/vi/setting/profile`.

### Chunk 2: Providers page and side panel

**2.1 `feat(web): add the Manage provider panel`**
Panel with header, Model, sign-in row, Test, Remove. Open it from a "Manage" button on today's cards, and drop from the cards what the panel now holds, except the model picker's "make default" behaviour.
Files: `setting/providers/components/{ManageProviderPanel.tsx (new), ProvidersPage, ConnectionCard, ModelPicker, RemoveConnectionDialog, ConnectionTestResultMessage}.tsx`, `messages/{en,vi}/providers.json`.
Test: static render per auth type shows the right sections and never the key.

**2.2 `feat(web): show the provider in use and the other providers`**
Add pure helpers (split into in-use and others, meta line, monogram, status from the table above) and build the card, list and page header. Delete `ConnectionCard`. Remove the white wrapper in `providers/page.tsx`.
Files: `utils/ai/providerView.ts`, `setting/providers/{page.tsx, components/InUseCard.tsx, ProviderList.tsx, ProvidersPage.tsx, ModelPicker.tsx}`, messages.
Test: every row of the status table, no default, meta line per auth type.

**2.3 `feat(web): rename a provider and change its key or address`**
Wire `update`. Add a silent model reload to `useProviderConnections` and call it after a key or address change. "Replace key" on a `secret_missing` row opens the panel in key editing. Update the `needsReentering` text.
Files: `ManageProviderPanel.tsx`, `ProviderList.tsx`, `InUseCard.tsx`, `hooks/ai/useProviderConnections.ts`, `utils/ai/buildConnectionPayload.ts` (update payload), messages.
Test: payload builder (only changed, trimmed, non-blank fields), Save enablement.

### Chunk 3: add dialog and remaining states

**3.1 `feat(web): choose and set up a provider in one dialog`**
Two panes, no Back step. Keep the existing handlers (test, save, sign in, cancel on unmount). Reuse `ApiKeyForm`, `LocalAddressForm` and `SignInForm`; retire `ProviderPresetPicker` from the dialog.
Files: `setting/providers/components/{AddConnectionDialog, ProviderPresetList (new), ApiKeyForm, LocalAddressForm, SignInForm}.tsx`, messages.
Test: list groups with and without sign-in kinds and secret storage.

**3.2 `feat(web): restyle the empty, loading and error states`**
Empty state, skeletons, load error, banner, remove dialog radius, toast class. Delete components and message keys no longer used.
Files: `EmptyProvidersState.tsx`, `ProviderPresetPicker.tsx` (delete if unused), `SecretStorageBanner.tsx`, `RemoveConnectionDialog.tsx`, `ProvidersPage.tsx`, messages.
Test: empty state with secret storage unavailable disables only API key Providers; `providerPresets.test.ts` still passes.

**3.3 `feat(web): fit the providers page and dialogs to narrow windows`**
Stacked card and rows, full-width add button, full-width panel, stacked dialog (open question 4). Check the whole redesign at 420px, 768px and 1280px, in both themes and both languages.
Files: the components of chunk 2 and 3.1.
Test: none new; browser check.

## Checks and baseline

Run from the repo root. Results on this branch before any change (2026-12-23):

| Command | Result |
| --- | --- |
| `pnpm typecheck` | pass, 3 of 3 packages |
| `pnpm lint` | pass, 0 errors. Already there: 2618 warnings in web, 136 in api |
| `pnpm test` (about 4 min) | pass: web 215, desktop 132, api 740 (2 todo) |
| `pnpm --filter dozu-ui-service build` | pass, one CSS nesting warning from `topics/.../note/style.css` |
| `pnpm --filter dozu-desktop build:ui` | pass (run as a copy writing to a temp folder) |
| API and desktop main TypeScript compile | pass (emitted to a temp folder) |

Run `build:ui` after chunks 1 and 3; it catches static export problems. It replaces `apps/desktop/ui`, and `pnpm --filter api-services build` deletes `apps/api/dist`. A running `pnpm --filter dozu-desktop dev` uses both, so close it (or ask the user) first. The same applies to root `pnpm build`.

## Run it locally

**Browser** (quick; layout, empty state, local connections). Git Bash, two terminals, with a throwaway data folder:

```bash
DOZU_DATA_DIR='C:\Temp\dozu-scratch' HOST=127.0.0.1 PORT=3333 ALLOWED_ORIGINS=http://localhost:3000 pnpm dev:api
```

```bash
NEXT_PUBLIC_API_URL=http://localhost:3333 NEXT_PUBLIC_API_STREAM_SSE_URL=http://localhost:3333 pnpm dev:web
```

Open http://localhost:3000/en/setting/providers. There is no secret store here, so API key and sign-in Providers cannot be added, and `GET /api/ai/models` returns nothing, so there are no model lists or "Connected" pills. A local connection can be added (any server answering `/v1/models` will do).

**Desktop App** (all states; not tried while writing this plan). Close any running Dozu dev app, then:

```bash
pnpm --filter api-services build
pnpm --filter dozu-desktop build:ui
DOZU_DATA_DIR='C:\Temp\dozu-scratch' pnpm --filter dozu-desktop dev
```

Keep `DOZU_DATA_DIR` set so the Learner's real data is not touched. `apps/desktop/README.md` also offers live editing (`DOZU_UI_URL=http://localhost:3000` with `pnpm dev:web`), but only the static export is patched to read the service address from the app (`window.dozu.apiBase`), and the port is chosen at launch, so API calls from the dev server may not arrive. Check before relying on it.

## Blast radius

- **Pages with the sidebar** (all change): home, progress, schedule, stats, profile, all settings pages, topic workspace and its Anki settings, mind map pages, quiz pages, question edit, flashcard pages under mind map, Feynman, games.
- **Without sidebar or header** (no change): landing `/{locale}`, welcome, onboarding, admin. `about` and `blogs` have the sidebar on the Website only; the desktop build drops them.
- **Losing the header** gives 10vh (up to 75px) back to every page that had it. Check home, schedule, progress, a mind map page and a quiz.
- **Sidebar open by default** takes 184px more than today's 48px rail (232px against 48px). Check the topic workspace's resizable panels at 1280px, mind maps and the games.
- **Code that reads sidebar state**: `games/memory-match/components/MemoryMatchGame.tsx` calls `useSidebar()` (it does not use the value; it only needs the provider). `FlashcardsBrowse` has its own unrelated `isSidebarOpen`. Ctrl/Cmd+B still toggles.
- **Package tree**: `home/components/package/TreeView.tsx` is used only by the sidebar.
- **Callers of `ROUTES.SETTING_PROVIDERS`** (`ChatModelPicker`, `LessonChat`, `useGenerateErrorNotice`, `useNoProviderNotice`) keep working; the route does not change.
- **Website**: shares all of this code. Sign-in groups stay hidden there.
