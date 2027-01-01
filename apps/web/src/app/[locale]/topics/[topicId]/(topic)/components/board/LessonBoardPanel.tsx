'use client';

import { useCallback, useEffect, useRef } from 'react';
import { MapPin, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { Phase } from '@/components/whiteboard-player/engine';
import { lessonColumn, START } from '@/components/whiteboard-player/lessonColumn';
import { useLessonBoard } from '../../context/LessonBoardContext';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { pdfPages, storedVideoLabel } from '../../utils/boardPassage.utils';
import BoardScreen from './BoardScreen';
import ChatFallback from './ChatFallback';
import ChooseScreen from './ChooseScreen';
import ExplainScreen from './ExplainScreen';
import { ExistsScreen, MakingScreen, NoProviderScreen, ScreenNoteScreen } from './SmallScreens';

/**
 * The right side of the lesson while a board is open: it takes the place of the tabs. The tabs are not kept underneath:
 * the flashcard tab listens to the keys of the whole page, and what is typed in the answer box is not for it.
 */
export default function LessonBoardPanel() {
    const t = useTranslations('lessonBoard');
    const { state, store, transcript } = useLessonBoard();
    const { isLearningContentFullscreen, setIsLearningContentFullscreen } = useTopicWorkspace();
    const startedFull = useRef(isLearningContentFullscreen);
    const headingRef = useRef<HTMLDivElement>(null);
    const { phase } = state;

    // while an explanation is told the final picture needs room: the lesson folds away for it and comes back with a step, unless the
    // learner chose by hand (the same rule as on the sample page)
    const hidden = useRef(isLearningContentFullscreen);
    hidden.current = isLearningContentFullscreen;
    const column = useRef(START);
    const onExplainPhase = useCallback(
        (phase: Phase) => {
            const next = lessonColumn({ ...column.current, hidden: hidden.current }, { type: 'phase', phase });
            column.current = next;
            if (next.hidden !== hidden.current) setIsLearningContentFullscreen(next.hidden);
        },
        [setIsLearningContentFullscreen],
    );
    const toggleLesson = () => {
        column.current = lessonColumn({ ...column.current, hidden: hidden.current }, { type: 'toggle' });
        setIsLearningContentFullscreen(column.current.hidden);
    };

    // the lesson comes back as it was when the board closes
    useEffect(() => {
        const was = startedFull.current;
        return () => setIsLearningContentFullscreen(was);
    }, [setIsLearningContentFullscreen]);

    // a new screen starts at its top, with the reader's place on the panel itself
    useEffect(() => {
        headingRef.current?.scrollIntoView?.({ block: 'nearest' });
    }, [phase]);

    const passage = state.board?.passage;
    const label =
        phase === 'board' && passage
            ? passage.kind === 'pdf'
                ? pdfPages(passage).to > passage.page
                    ? t('pagesLabel', pdfPages(passage))
                    : t('pageLabel', { page: passage.page })
                : storedVideoLabel(transcript.current, passage, (from, to) => t('timesLabel', { from, to }))
            : phase === 'exists'
              ? ''
              : (state.request?.label ?? '');

    return (
        <section aria-label={t('panelLabel')} className="flex h-full min-h-0 flex-col" data-lesson-board>
            <div ref={headingRef} className="flex shrink-0 items-center justify-between gap-3 px-6 pb-3 pt-5">
                <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
                    <MapPin aria-hidden className="size-4 shrink-0" />
                    <span className="truncate">{label}</span>
                </p>
                <div className="flex items-center gap-1">
                    {(phase === 'board' || phase === 'explaining') && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={isLearningContentFullscreen ? t('showLesson') : t('hideLesson')}
                            title={isLearningContentFullscreen ? t('showLesson') : t('hideLesson')}
                            aria-pressed={isLearningContentFullscreen}
                            onClick={phase === 'explaining' ? toggleLesson : () => setIsLearningContentFullscreen((hidden) => !hidden)}
                        >
                            {isLearningContentFullscreen ? <PanelLeftOpen /> : <PanelLeftClose />}
                        </Button>
                    )}
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t('close')}
                        title={t('close')}
                        onClick={() => void store.close()}
                    >
                        <X />
                    </Button>
                </div>
            </div>
            <div className="relative min-h-0 flex-1 overflow-y-auto px-6 pb-4">
                {phase === 'choose' && <ChooseScreen />}
                {phase === 'making' && <MakingScreen />}
                {phase === 'noProvider' && <NoProviderScreen />}
                {phase === 'screen' && <ScreenNoteScreen />}
                {phase === 'exists' && <ExistsScreen />}
                {phase === 'chat' && <ChatFallback />}
                {phase === 'board' && <BoardScreen />}
                {phase === 'explaining' && <ExplainScreen onPhase={onExplainPhase} />}
            </div>
        </section>
    );
}
