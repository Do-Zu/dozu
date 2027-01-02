'use client';

import { useMemo, useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { Arrival } from '@/components/whiteboard-player/arrival';
import type { Phase } from '@/components/whiteboard-player/engine';
import Player from '@/components/whiteboard-player/Player';
import type { Session } from '@/components/whiteboard-player/types';
import { useLessonBoard } from '../../context/LessonBoardContext';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import ErrorNotice from './ErrorNotice';
import { onlyWhenChanged } from '../../utils/explainSignals.utils';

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
    const retrying = explanation?.retrying;
    const retryError = explanation?.retryError;
    const arrival = useMemo<Arrival>(
        () => ({ status, lostBecause, retrying, plan: plan ?? [], onRetry: () => void store.explain(), onStop: () => store.stopExplaining() }),
        [status, lostBecause, retrying, plan, store],
    );
    // The player runs its effects again when a callback it was given changes, and this screen renders often. So what it is given does not
    // change while this explanation is on screen (whatever `pause` and `onPhase` of the page are), and what it tells is told once per change:
    // the whole picture must not fold the lesson again after the learner brought it back, nor pause a video the learner resumed.
    const latest = useRef({ pause, onPhase });
    latest.current = { pause, onPhase };
    const id = explanation?.id;
    const handlers = useMemo(() => {
        void id;
        return {
            // two voices at once would be worse than none: the lesson is paused again whenever the tutor moves to a line of it
            onLit: onlyWhenChanged<string>((at) => {
                store.setExplainLit(at);
                if (at) latest.current.pause();
            }),
            onPhaseChange: onlyWhenChanged<Phase>((phase) => {
                if (phase === 'telling') latest.current.pause();
                latest.current.onPhase(phase);
            }),
        };
    }, [store, id]);
    if (!explanation) return null;

    return (
        <section aria-label={t('label')} className="flex h-full min-h-[39rem] flex-col gap-3" data-testid="explain-screen">
            {title && <h2 className="shrink-0 text-xl font-semibold leading-snug">{title}</h2>}
            <p className="shrink-0 text-sm leading-5 text-muted-foreground">
                {t('aiNote')} {t('notSaved')}
            </p>
            {retryError && <ErrorNotice error={retryError} />}
            <div className="min-h-0 flex-1">
                <Player key={explanation.id} session={session} arrival={arrival} voiceLang={lang} questions={explanation.questions} questionsEnded={!!explanation.questionsEnded} onLitChange={handlers.onLit} onPhaseChange={handlers.onPhaseChange} />
            </div>
        </section>
    );
}
