# Home page

The Learner's Home (`apps/web/src/app/[locale]/home/page.tsx`) is built around one thing to do next.

From the top:

1. **Current lesson**: its name, progress, what is left, and "Resume session" (`/tracking/current-learning`). Hidden when there is nothing to resume.
2. **Add bar**: a YouTube link field and "Upload PDF". Both open the existing import dialogs. Websites and pasted text are not processed yet, so the bar does not offer them.
3. **Lessons**: a flat list with the filters All, New, Learning and Due (the numbers count cards), sorting, search, and a menu per lesson (add to package, edit, delete).

A Learner with no lesson sees "What do you want to learn?", the add bar, and a link to create an empty lesson.

## Look

- One solid page colour and one accent, from `.home-theme` in `styles/theme.css` (light and dark).
- Glass (translucent and blurred) only on the side rail and the add bar.
- The sidebar opens as the icon rail on Home. Expanding it there lasts until the Learner leaves, and the choice saved for other pages is not changed.

## Not built yet

- A preview of the next card beside the current lesson: `/tracking/current-learning` returns no card.
