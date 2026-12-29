import { describe, expect, it } from 'vitest';
import { feedbackKey, isNearEnd } from '../followEnd.utils';

const box = (scrollTop: number, clientHeight = 200, scrollHeight = 600) => ({ scrollTop, clientHeight, scrollHeight });

describe('following the newest text of a scrolling area', () => {
    it('follows while the reader is at the end, or within a few pixels of it', () => {
        expect(isNearEnd(box(400))).toBe(true);
        expect(isNearEnd(box(380))).toBe(true);
        // a fraction of a pixel short, as scrolling by wheel and zoom produce
        expect(isNearEnd(box(399.5))).toBe(true);
    });

    it('lets go once the reader has scrolled up to read something earlier', () => {
        expect(isNearEnd(box(300))).toBe(false);
        expect(isNearEnd(box(0))).toBe(false);
    });

    it('follows an area that has nothing to scroll', () => {
        expect(isNearEnd(box(0, 300, 300))).toBe(true);
        expect(isNearEnd(box(0, 300, 250))).toBe(true);
    });
});

describe('the key of the feedback a check or "Show the answer" leaves', () => {
    it('changes when a check comes back, the answer is shown, or a check fails', () => {
        const base = { tries: 1, answerTitle: null, failed: false };

        expect(feedbackKey(base)).toBe(feedbackKey({ ...base }));
        expect(feedbackKey({ ...base, tries: 2 })).not.toBe(feedbackKey(base));
        expect(feedbackKey({ ...base, answerTitle: 'Launches executors' })).not.toBe(feedbackKey(base));
        expect(feedbackKey({ ...base, failed: true })).not.toBe(feedbackKey(base));
    });
});
