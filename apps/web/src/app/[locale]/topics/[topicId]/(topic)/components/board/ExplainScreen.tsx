'use client';

import { useCallback, useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { Arrival } from '@/components/whiteboard-player/arrival';
import type { Phase } from '@/components/whiteboard-player/engine';
import Player from '@/components/whiteboard-player/Player';
import type { Session } from '@/components/whiteboard-player/types';
import { useLessonBoard } from '../../context/LessonBoardContext';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';

/**
 * The trial of the explaining board: the passage explained step by step and told while it arrives, in the language of the
 * lesson board, with the voice when Windows has one. The video stays paused while the tutor tells. Nothing is stored, and the
 * learner is told so. Each sentence lights the line of the lesson it comes from (the transcript marks it).
 */
export default function ExplainScreen({ onPhase }: { onPhase: (phase: Phase) => void }) {
    const t = useTranslations('lessonBoard.explain');
    const { state, store } = useLessonBoard();
    const { pause } = useTopicWorkspace();
    const lang = useLocale() === 'vi' ? 'vi' : 'en';
    const explanation = state.explanation;
    const title = explanation?.title ?? '';
    const steps = explanation?.steps;
    const session = useMemo<Session>(() => ({ title, steps: steps ?? [] }), [title, steps]);
    const status = explanation?.status ?? 'arriving';
    const plan = explanation?.plan;
    const lostBecause = explanation?.lostBecause;
    const arrival = useMemo<Arrival>(
        () => ({ status, lostBecause, plan: plan ?? [], onRetry: () => void store.explain(), onStop: () => store.stopExplaining() }),
        [status, lostBecause, plan, store],
    );
    // two voices at once would be worse than none: the lesson is paused again whenever the tutor moves to a line of it
    const onLit = useCallback(
        (at: string) => {
            store.setExplainLit(at);
            if (at) pause();
        },
        [store, pause],
    );
    const onPhaseChange = useCallback(
        (phase: Phase) => {
            if (phase === 'telling') pause();
            onPhase(phase);
        },
        [pause, onPhase],
    );
    if (!explanation) return null;

    return (
        <section aria-label={t('label')} className="flex h-full min-h-[39rem] flex-col gap-3" data-testid="explain-screen">
            {title && <h2 className="shrink-0 text-xl font-semibold leading-snug">{title}</h2>}
            <p className="shrink-0 text-sm leading-5 text-muted-foreground">
                {t('aiNote')} {t('notSaved')}
            </p>
            <div className="min-h-0 flex-1">
                <Player key={explanation.id} session={session} arrival={arrival} voiceLang={lang} onLitChange={onLit} onPhaseChange={onPhaseChange} />
            </div>
        </section>
    );
}
