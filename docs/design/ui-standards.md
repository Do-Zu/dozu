# UI standards for apps/web

The Desktop App builds its UI from the same code (ADR 0009), so these rules apply to both.

## Rules

1. Colour comes from a token. Do not write hex, `rgb()`, `hsl()` or a Tailwind palette class (`text-gray-600`, `bg-blue-500`) for anything a token covers. In CSS, use `hsl(var(--token))`, or `hsl(var(--token) / 0.3)` for opacity.
2. Do not add a `dark:` class to flip a token. The token already has a dark value. Existing `dark:` classes are for places where the two themes use a different token or opacity, or a colour outside the tokens.
3. `white` and `black` are literal white and black in both themes. Use them only for things that stay that way, such as overlays (`bg-black/50`). For a surface or for body text, use a token. On a solid fill, use its `-foreground` token. `success-foreground` and `warning-foreground` turn dark navy in dark mode, so a button on `success` that must keep white text in both themes uses `text-white`. The shared `destructive` button, badge and toast use `text-destructive-foreground`, which is near white in both.
4. Opacity modifiers work on every token: `bg-brand/10`, `border-success/30`.
5. Use a shared component from `src/components/ui` before building your own.

A plain action button or text field uses `Button` or `Input`, with `className` for a different shape. Some raw `<button>` and `<input>` elements remain on purpose: toggles, tabs, option cards, menu rows, icon and text controls inside custom layouts, file, checkbox, radio and number inputs, the Pomodoro panel, the editor primitives and `global-error.tsx`. The shared components would change how they look.

## Tokens

The class name is the token name after the utility prefix: `bg-surface-raised`, `text-link`, `border-info-border`.

| Token | Use for |
|---|---|
| `background`, `card`, `popover` (+ `card-foreground`, `popover-foreground`) | page, card and floating surfaces, and the text on them |
| `surface-raised` | a surface that is white in light mode and lighter than the page in dark mode |
| `foreground` | headings and strong text |
| `body-foreground` | running text that is one step softer |
| `muted-foreground` | secondary text |
| `subtle-foreground` | placeholders, idle icons, disabled text |
| `link` | links and accent text |
| `muted` | quiet fills, tracks, chips |
| `accent` (+ `accent-foreground`) | hover fill on neutral items, and the text on it |
| `border` | decorative borders and dividers |
| `border-strong` (`border-border-strong`) | control borders |
| `input`, `ring` | field borders, focus ring |
| `primary`, `secondary` (+ `-foreground`) | the default and secondary buttons |
| `brand`, `brand-hover`, `brand-foreground` | blue actions, selected state, blue focus |
| `success`, `warning`, `destructive` (+ `-foreground`) | solid fills, bars, dots, strong borders, and text on a solid fill |
| `success-text`, `warning-text`, `destructive-text` | status text and icons on the page surface |
| `success-soft`, `warning-soft`, `destructive-soft`, `info-soft` (+ `-foreground`) | status tags and panels |
| `info-border` | border of an info panel |
| `gradient-from`, `gradient-to` (+ `-hover`) | the blue to purple gradient |
| `sidebar-*` | the sidebar |
| `chart-1` to `chart-5` | chart series in CSS |

`.home-theme` in `theme.css` gives the Home page its own values for some of these tokens. `DefaultLayout` sets the class while Home is open, so menus and dialogs, which are portals, keep the app's values.

## Type, radius, shadow

Font sizes: the Tailwind scale plus `text-2xs` (11px), `text-sm-compact` (13px) and `text-md` (15px). The three extra ones set the size only, not the line height.

| Radius | px | Use for |
|---|---|---|
| `rounded-sm` | 4 | checkbox, menu item, tab trigger, small chip |
| `rounded-md` | 6 | menu, popover, tooltip, tab list |
| `rounded-lg` | 8 | compact tile, default card, alert |
| `rounded-xl` | 12 | navigation item, list row, toast |
| `rounded-2xl` | 16 | input, textarea, select trigger, large card |
| `rounded-3xl` | 24 | text button, all sizes |
| `rounded-full` | | chip, badge, avatar, round icon button |

`--radius` in `theme.css` (0.5rem) sets `rounded-lg`; `rounded-md` is 2px less and `rounded-sm` 4px less.

The base `Dialog` and `AlertDialog` are `sm:rounded-lg`. Also allowed: `rounded-[10px]` for an icon square and `rounded-[20px]` for a large custom dialog.

Shadows: `shadow-sm` for a resting card, `shadow-md` for popovers, menus and hover, `shadow-lg` for dialogs, sheets and toasts. Glows on marketing and study screens are decoration and stay local.

## Changing the palette

1. Edit `apps/web/src/styles/theme.css`. It holds every token, light values under `:root` and dark values under `.dark`, as bare HSL channels (`222.2 47.4% 11.2%`). Always change both.
2. A new colour token also needs a line in `apps/web/tailwind.config.ts`.
3. A new font size, or any other new name in a Tailwind scale, also needs registering in `apps/web/src/lib/utils.ts`. Otherwise `cn` reads it as a colour and drops it.

## What is outside the tokens

These keep their own colours on purpose:

- mind map themes (`constants/mindmap/colorTheme.constant.ts`), colours a Learner picks for a node or a highlight, and provider colours
- categorical sets: schedule events (`components/schedule/constant.ts`, `components/ui/full-calendar.tsx`), quiz types and question states, quiz health levels, admin category and status selects
- the Pomodoro panel, which is always dark glass
- Chart.js and WebGL colours, which cannot read CSS variables
- the print window, PNG export and QR output, which must not follow the theme
- the Tiptap template variables (`styles/_variables.scss`)
- code blocks and syntax highlighting, which are dark in both themes
- decorative gradients and glows
- `app/global-error.tsx`, which loads no stylesheet
