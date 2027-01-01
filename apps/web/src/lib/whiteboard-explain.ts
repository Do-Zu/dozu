/**
 * The trial of the explaining board on a lesson page: with it on, "Why it works" in "I'm stuck here" asks the learner's AI
 * provider for a step-by-step explanation of the passage and tells it on the whiteboard, with the voice (docs/lesson-whiteboard.md).
 * It is hidden from learners until the trial has shown it is good: on in local development, and in any other build only when
 * `NEXT_PUBLIC_DOZU_WHITEBOARD_EXPLAIN` was `1` when it was built. The Desktop App's `build:ui` sets that by itself, so a UI built by
 * hand has it with nothing to set; the release workflow sets `0` (apps/desktop/scripts/explain-trial.cjs). Off, the lesson page is as it always was. Nothing links to it.
 */
export const isWhiteboardExplainEnabled = (): boolean => process.env.NEXT_PUBLIC_DOZU_WHITEBOARD_EXPLAIN === '1' || process.env.NODE_ENV === 'development';
