/** How far from the end an area may be scrolled and still count as "at the end". */
export const END_SLACK_PX = 32;

export interface ScrollMetrics {
    scrollTop: number;
    clientHeight: number;
    scrollHeight: number;
}

/**
 * Whether the reader is at the end of a scrolling area, so new text should carry them along. Someone who has scrolled up
 * to read an earlier exchange is not pulled down by new words.
 */
export const isNearEnd = ({ scrollTop, clientHeight, scrollHeight }: ScrollMetrics, slack = END_SLACK_PX): boolean =>
    scrollHeight - scrollTop - clientHeight <= slack;

/** What a check, a failed check or "Show the answer" leaves in view; a new key means feedback has just arrived. */
export const feedbackKey = ({ tries, answerTitle, failed }: { tries: number; answerTitle: string | null; failed: boolean }): string =>
    `${tries}|${answerTitle ?? ''}|${failed ? 'failed' : 'ok'}`;
