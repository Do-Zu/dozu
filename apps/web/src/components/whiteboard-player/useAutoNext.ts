'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AutoNextStage } from './autoNext';
import { createAutoNextClock, type AutoNextClock, type AutoNextView } from './autoNextClock';

/**
 * The timer of a step that goes on by itself, for the player (`autoNext.ts` decides, `autoNextClock.ts` keeps the time). It is told
 * what is wanted at each render, and what it is told again changes nothing: a re-render or a new timeline does not start the 5 seconds
 * over. `cancel` is for the learner's own action, and works at once, before the player has rendered it.
 */
export const useAutoNext = ({ stage, held, stepKey, onGo, tickMs }: { stage: AutoNextStage; held: boolean; stepKey: string; onGo: () => void; tickMs: number }): AutoNextView & { cancel: () => void } => {
    const [view, setView] = useState<AutoNextView>({ stage: 'off', run: 0, left: 0 });
    const clock = useRef<AutoNextClock>();
    const go = useRef(onGo);
    go.current = onGo;
    const wanted = useRef({ stage, held, key: stepKey });
    wanted.current = { stage, held, key: stepKey };

    useEffect(() => {
        const made = createAutoNextClock({ onGo: () => go.current(), onChange: setView, tickMs });
        clock.current = made;
        made.update(wanted.current);
        return () => {
            made.dispose();
            if (clock.current === made) clock.current = undefined;
        };
    }, [tickMs]);
    useEffect(() => {
        clock.current?.update({ stage, held, key: stepKey });
    }, [stage, held, stepKey]);

    const cancel = useCallback(() => clock.current?.cancel(), []);
    return { ...view, cancel };
};

/** Whether the page (the window, the tab) is hidden: nothing counts down for a learner who cannot see it. */
export const usePageHidden = (): boolean => {
    const [hidden, setHidden] = useState(false);
    useEffect(() => {
        const update = () => setHidden(document.visibilityState === 'hidden');
        update();
        document.addEventListener('visibilitychange', update);
        return () => document.removeEventListener('visibilitychange', update);
    }, []);
    return hidden;
};
