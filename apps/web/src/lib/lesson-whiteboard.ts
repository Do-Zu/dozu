/**
 * The stuck-moment whiteboard of a lesson (docs/lesson-whiteboard.md) is shown, in the Website and in the Desktop App.
 * `NEXT_PUBLIC_DOZU_LESSON_WHITEBOARD=0` hides it, set when the web app is built or started (`next dev`, `next build`,
 * or the Desktop App's `build:ui`). Only the exact value `0` does. With it off, the lesson page has no stuck button, no
 * fourth action in the selection menu and no board, and makes no request to `/topics/:topicId/board`.
 */
export const isLessonWhiteboardEnabled = (): boolean => process.env.NEXT_PUBLIC_DOZU_LESSON_WHITEBOARD !== '0';
