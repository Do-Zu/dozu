'use client';

import { useMemo } from 'react';
import { HelpCircle, MessageCircle, Network, Wrench } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { isWhiteboardExplainEnabled } from '@/lib/whiteboard-explain';
import { useLessonBoard } from '../../context/LessonBoardContext';
import type { BoardKind } from '../../types/lessonBoard.type';
import {
    canEndLater,
    canStartEarlier,
    endLater,
    MAX_PASSAGE_WORDS,
    passageLabel,
    passageWords,
    rangeOfPassage,
    startEarlier,
    videoPassage,
    type LineRange,
} from '../../utils/boardPassage.utils';
import ErrorNotice from './ErrorNotice';

const KINDS = [
    { kind: 'term', icon: MessageCircle },
    { kind: 'fits', icon: Network },
    { kind: 'why', icon: HelpCircle },
    { kind: 'use', icon: Wrench },
] as const;

/** F3: what kind of stuck, what is confusing, and which passage. A kind starts the board. */
export default function ChooseScreen() {
    const t = useTranslations('lessonBoard.choose');
    const tTimes = useTranslations('lessonBoard');
    const { state, store, transcript } = useLessonBoard();
    const request = state.request;

    const lines = transcript.current;
    const range = useMemo(() => (request ? rangeOfPassage(lines, request.passage) : null), [lines, request]);
    if (!request) return null;

    const isVideo = request.passage.kind === 'video';
    const words = isVideo && range ? passageWords(lines, range) : request.words;
    const tooLong = words > MAX_PASSAGE_WORDS;

    const move = (next: LineRange) => {
        store.setRequest({
            passage: videoPassage(lines, next),
            label: passageLabel(lines, next, (from, to) => tTimes('timesLabel', { from, to })),
            words: passageWords(lines, next),
        });
    };
    const start = (kind: BoardKind) => {
        store.setRequest({ kind });
        // the trial: "Why it works" is explained step by step and told on the whiteboard; the other kinds are made as ever
        if (kind === 'why' && isWhiteboardExplainEnabled()) void store.explain();
        else void store.make();
    };

    return (
        <div className="flex flex-col gap-5">
            <h2 className="text-xl font-semibold">{t('title')}</h2>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
                <div className="min-w-0">
                    <p className="text-md font-semibold">{request.label}</p>
                    <p className="text-sm-compact text-muted-foreground">
                        {isVideo
                            ? t('highlighted')
                            : request.passage.kind === 'pdf' && request.passage.text
                              ? t('pdfSelected')
                              : t('pdfPage')}
                    </p>
                </div>
                {isVideo && range && (
                    <div className="flex flex-wrap gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            className="h-11 px-5"
                            disabled={!canStartEarlier(lines, range)}
                            onClick={() => move(startEarlier(lines, range))}
                        >
                            {t('startEarlier')}
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            className="h-11 px-5"
                            disabled={!canEndLater(lines, range)}
                            onClick={() => move(endLater(lines, range))}
                        >
                            {t('endLater')}
                        </Button>
                    </div>
                )}
            </div>

            {tooLong && (
                <p role="alert" className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning-soft-foreground">
                    {t('tooLong', { where: isVideo ? t('tooLongVideo') : t('tooLongPdf') })}
                </p>
            )}

            {state.error && <ErrorNotice error={state.error} />}

            <div className="flex flex-col gap-1.5">
                <label htmlFor="board-confusion" className="text-sm font-medium">
                    {t('confusionLabel')}{' '}
                    <span className="font-normal text-muted-foreground">{t('confusionHint')}</span>
                </label>
                <Input
                    id="board-confusion"
                    value={request.confusion}
                    maxLength={500}
                    placeholder={t('confusionPlaceholder')}
                    className="h-12"
                    onChange={(event) => store.setRequest({ confusion: event.target.value })}
                />
            </div>

            <div className="flex flex-col gap-2.5">
                <h3 className="text-sm font-medium">{t('pick')}</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                    {KINDS.map(({ kind, icon: KindIcon }) => (
                        <button
                            key={kind}
                            type="button"
                            disabled={tooLong}
                            onClick={() => start(kind)}
                            className={cn(
                                'flex items-center gap-3.5 rounded-2xl border bg-background p-4 text-left transition-colors',
                                'hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
                            )}
                        >
                            <KindIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                            <span className="flex flex-col">
                                <span className="text-md font-semibold">{t(`kinds.${kind}.title`)}</span>
                                <span className="text-sm text-muted-foreground">{t(`kinds.${kind}.hint`)}</span>
                            </span>
                        </button>
                    ))}
                </div>
                <div>
                    <Button
                        type="button"
                        variant="ghost"
                        className="h-11 px-4"
                        disabled={tooLong}
                        onClick={() => start('auto')}
                    >
                        {t('kinds.auto')}
                    </Button>
                </div>
            </div>
        </div>
    );
}
