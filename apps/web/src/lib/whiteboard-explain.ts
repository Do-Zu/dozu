/**
 * The trial of the explaining board on a lesson page: with it on, "Why it works" in "I'm stuck here" asks the learner's AI
 * provider for a step-by-step explanation of the passage and tells it on the whiteboard, with the voice (docs/lesson-whiteboard.md).
 * It is hidden from learners until the trial has shown it is good: on in local development (the Website, and the Desktop App
 * pointed at the development server with `DOZU_UI_URL`), and in any other build only when
 * `NEXT_PUBLIC_DOZU_WHITEBOARD_EXPLAIN=1` was set when it was built. Off, the lesson page is as it always was. Nothing links to it.
 */
export const isWhiteboardExplainEnabled = (): boolean => process.env.NEXT_PUBLIC_DOZU_WHITEBOARD_EXPLAIN === '1' || process.env.NODE_ENV === 'development';
