import { IS_DESKTOP_TARGET } from '@/lib/desktop-target';

/**
 * The sample whiteboard page (`/whiteboard-sample`) is for developers, until the feature ships (step 6 of
 * docs/lesson-whiteboard.md). It is on when running `next dev` on the Website, and in any other build only when
 * `NEXT_PUBLIC_DOZU_WHITEBOARD_SAMPLE=1` was set at build time. Nothing links to it.
 */
export const isWhiteboardSampleEnabled = (): boolean =>
    process.env.NEXT_PUBLIC_DOZU_WHITEBOARD_SAMPLE === '1' || (process.env.NODE_ENV === 'development' && !IS_DESKTOP_TARGET);
