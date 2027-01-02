import { AUTO_NEXT_MS, QUESTION_HOLD_MS, type AutoNextStage } from './autoNext';

/**
 * The timer behind a step that goes on by itself (`autoNext.ts` decides what is wanted; this keeps the time). It has no React in it:
 * the hook `useAutoNext` gives it what is wanted at each render, and it does nothing new for what it was already told.
 *
 * - The time belongs to the end of one step (`key`): said again, in another render or with a new timeline, it goes on where it was.
 * - `hold`: the wait for a question that may still come, at most `QUESTION_HOLD_MS`; then the countdown starts anyway. What was
 *   waited is kept when it is held.
 * - `count`: `AUTO_NEXT_MS`, then `onGo`, once. Held, it is cleared, and starts whole again when let go.
 * - `cancel`: the learner moved, or stayed. Nothing more happens for this end of a step, not even if something says so again before
 *   the player has rendered what the learner did (Next pressed at 4.99 seconds must not be followed by a second step).
 */

export interface AutoNextView {
    /** What is going on: `off` nothing, `hold` the wait for a question, `count` the countdown (also while it is held: it starts when let go). */
    stage: AutoNextStage;
    /** Changes each time a countdown starts, so that what shows it starts from its beginning. */
    run: number;
    /** The seconds left of the countdown, when `tickMs` asks for them (else 0). */
    left: number;
}

export interface AutoNextClock {
    update(input: { stage: AutoNextStage; held: boolean; key: string }): void;
    cancel(): void;
    dispose(): void;
}

export const createAutoNextClock = ({ onGo, onChange, tickMs = 0 }: { onGo: () => void; onChange: (view: AutoNextView) => void; tickMs?: number }): AutoNextClock => {
    let key: string | undefined;
    /** The end of this step went on, or the learner moved: nothing more for it. */
    let spent = false;
    /** How long of the wait for a question was used before it was held. */
    let holdUsed = 0;
    /** The wait is over: what runs is the countdown. */
    let inCount = false;
    let run = 0;
    let running: 'hold' | 'count' | undefined;
    let startedAt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ticker: ReturnType<typeof setInterval> | undefined;
    let view: AutoNextView = { stage: 'off', run: 0, left: 0 };

    const publish = (stage: AutoNextStage, left = 0) => {
        if (view.stage === stage && view.run === run && view.left === left) return;
        view = { stage, run, left };
        onChange(view);
    };
    const clear = () => {
        if (timer !== undefined) clearTimeout(timer);
        if (ticker !== undefined) clearInterval(ticker);
        timer = ticker = undefined;
        running = undefined;
    };
    const leftNow = () => Math.max(0, Math.ceil((AUTO_NEXT_MS - (Date.now() - startedAt)) / 1000));

    const fire = () => {
        spent = true;
        clear();
        publish('off');
        onGo();
    };
    const startCount = () => {
        clear();
        inCount = true;
        run++;
        running = 'count';
        startedAt = Date.now();
        timer = setTimeout(fire, AUTO_NEXT_MS);
        if (tickMs > 0) ticker = setInterval(() => publish('count', leftNow()), tickMs);
        publish('count', tickMs > 0 ? leftNow() : 0);
    };
    const startHold = () => {
        clear();
        running = 'hold';
        startedAt = Date.now();
        timer = setTimeout(startCount, Math.max(0, QUESTION_HOLD_MS - holdUsed));
        publish('hold');
    };
    const pause = () => {
        if (running === 'hold') holdUsed += Date.now() - startedAt;
        clear();
    };

    return {
        update: ({ stage, held, key: next }) => {
            if (next !== key) {
                clear();
                key = next;
                spent = false;
                holdUsed = 0;
                inCount = false;
            }
            if (spent || stage === 'off') {
                clear();
                if (stage === 'off') {
                    holdUsed = 0;
                    inCount = false;
                }
                publish('off');
                return;
            }
            const want: AutoNextStage = inCount ? 'count' : stage;
            if (held) {
                pause();
                publish(want);
                return;
            }
            if (running !== want) (want === 'count' ? startCount : startHold)();
        },
        cancel: () => {
            spent = true;
            clear();
            publish('off');
        },
        dispose: () => {
            clear();
            key = undefined;
        },
    };
};
