/**
 * The control row while a step waits to go on by itself (hold or countdown) holds one button more than it did, Pause. With the
 * "Get a voice" button there as well it needs more than a narrow panel has, and a row that wraps makes the board lose a line of
 * buttons for a few seconds. So the words give way, the voice button's first and "Show me again" next, below the widths the row needs.
 *
 * The limits are the widths of the row measured in both languages (px; the width of the board; the longer of English and
 * Vietnamese, with the downloading label and its percent, and 4 px to spare):
 *   - with the fill on Next, the voice button with its words and "Show me again" with its words: 544 (English);
 *   - with the seconds as text: 656 (Vietnamese);
 *   - the voice button an icon, "Show me again" with its words: 446 with the fill, 549 with the seconds (English).
 * Below the last of those the row holds icons only. The seconds as text still need 421 px (English) or about 455 px (Vietnamese)
 * for that row, so the row wraps below those with reduced motion; nothing smaller is left to take away.
 */
export const COUNTDOWN_ROW = { fill: 548, seconds: 660, againFill: 450, againSeconds: 553 } as const;

export const countdownRow = ({ width, voiceButton, autoOn, seconds }: { width: number; voiceButton: boolean; autoOn: boolean; seconds: boolean }): { voiceIcon: boolean; againIcon: boolean } => {
    if (!voiceButton || width <= 0 || !autoOn) return { voiceIcon: false, againIcon: false };
    return {
        voiceIcon: width < (seconds ? COUNTDOWN_ROW.seconds : COUNTDOWN_ROW.fill),
        againIcon: width < (seconds ? COUNTDOWN_ROW.againSeconds : COUNTDOWN_ROW.againFill),
    };
};
