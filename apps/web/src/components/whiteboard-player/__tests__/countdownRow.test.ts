import { describe, expect, it } from 'vitest';
import { COUNTDOWN_ROW, countdownRow } from '../countdownRow';

/**
 * While a step waits to go on by itself the control row holds Pause, "Get a voice", the questions button, "Show me again" and Next
 * (and, with less motion, the seconds left). The limits come from the measured widths of the longest case in both languages.
 */
const base = { voiceButton: true, autoOn: true, seconds: false };
const row = (over: Partial<Parameters<typeof countdownRow>[0]>) => countdownRow({ width: 621, ...base, ...over });

describe('the control row while a step waits to go on by itself', () => {
    it('keeps the words of "Get a voice" where they fit: 548 px with the fill, 660 with the seconds as text', () => {
        expect(row({ width: 1000 })).toEqual({ voiceIcon: false, againIcon: false });
        expect(row({ width: COUNTDOWN_ROW.fill })).toEqual({ voiceIcon: false, againIcon: false });
        expect(row({ width: COUNTDOWN_ROW.fill - 1 })).toMatchObject({ voiceIcon: true, againIcon: false });
        expect(row({ width: COUNTDOWN_ROW.seconds, seconds: true })).toMatchObject({ voiceIcon: false });
        expect(row({ width: COUNTDOWN_ROW.seconds - 1, seconds: true })).toMatchObject({ voiceIcon: true });
    });

    it('lets "Show me again" give way below 450 px with the fill and below 553 px with the seconds as text', () => {
        expect(row({ width: COUNTDOWN_ROW.againFill })).toMatchObject({ againIcon: false });
        expect(row({ width: COUNTDOWN_ROW.againFill - 1 })).toEqual({ voiceIcon: true, againIcon: true });
        expect(row({ width: COUNTDOWN_ROW.againSeconds, seconds: true })).toMatchObject({ againIcon: false });
        expect(row({ width: COUNTDOWN_ROW.againSeconds - 1, seconds: true })).toEqual({ voiceIcon: true, againIcon: true });
    });

    it('keeps the order: the voice button gives way before "Show me again", at every width', () => {
        for (const seconds of [false, true]) for (let width = 300; width < 900; width += 1) {
            const { voiceIcon, againIcon } = row({ width, seconds });
            if (againIcon) expect(voiceIcon).toBe(true);
        }
    });

    it('does nothing without the button, or before the width is known', () => {
        expect(row({ width: 400, voiceButton: false })).toEqual({ voiceIcon: false, againIcon: false });
        expect(row({ width: 0 })).toEqual({ voiceIcon: false, againIcon: false });
    });

    it('does nothing for the row in the other phases', () => {
        expect(row({ width: 465, autoOn: false })).toEqual({ voiceIcon: false, againIcon: false });
    });

});
