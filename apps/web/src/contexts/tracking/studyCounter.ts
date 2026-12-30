/** Without input for this long, the learner counts as away and the clock stops. */
export const IDLE_LIMIT_MS = 30_000;

/** Study that has not been saved yet. */
export interface IStudyReport {
    activeMs: number;
    items: number;
    correct: number;
    isFirst: boolean;
}

/**
 * Counts one study session so that each minute and each rated card is saved once: every report holds only what was
 * studied since the previous one.
 */
export class StudyCounter {
    private lastInputAt = 0;
    private activeMs = 0;
    private rated = 0;
    private correct = 0;
    private savedRated = 0;
    private savedCorrect = 0;
    private hasSaved = false;

    constructor(now: number) {
        this.reset(now);
    }

    reset(now: number) {
        this.lastInputAt = now;
        this.activeMs = this.rated = this.correct = this.savedRated = this.savedCorrect = 0;
        this.hasSaved = false;
    }

    /** The learner did something. The gap since the previous input counts, up to the idle limit. */
    input(now: number) {
        this.activeMs += Math.min(now - this.lastInputAt, IDLE_LIMIT_MS);
        this.lastInputAt = now;
    }

    /** The window is visible again: the time it was hidden does not count. */
    wake(now: number) {
        this.lastInputAt = now;
    }

    /** Totals for the whole session. */
    setRated(rated: number, correct: number) {
        this.rated = rated;
        this.correct = correct;
    }

    /** Hands over what is unsaved, or `null` when a report was made and no card has been rated since. */
    take(now: number): IStudyReport | null {
        const items = this.rated - this.savedRated;
        if (this.hasSaved && items === 0) return null;
        this.input(now);
        const report = {
            activeMs: this.activeMs,
            items,
            correct: this.correct - this.savedCorrect,
            isFirst: !this.hasSaved,
        };
        this.activeMs = 0;
        this.savedRated = this.rated;
        this.savedCorrect = this.correct;
        this.hasSaved = true;
        return report;
    }

    /** The report was not saved, so the next one includes it. */
    giveBack(report: IStudyReport) {
        this.activeMs += report.activeMs;
        this.savedRated -= report.items;
        this.savedCorrect -= report.correct;
        if (report.isFirst) this.hasSaved = false;
    }
}
