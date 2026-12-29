'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useLessonBoardOptional } from '../../context/LessonBoardContext';

/**
 * Shown on the lesson after a board was closed with changes the Local Service never got (the learner's drawing or typed
 * answer). They are on this page only: a reload loses them, and opening the board again sends them.
 */
export default function UnsavedBoardNotice() {
    const t = useTranslations('lessonBoard');
    const board = useLessonBoardOptional();
    if (!board || board.state.phase !== 'closed' || !board.state.unsavedOnClose) return null;
    return (
        <div
            role="alert"
            className="mx-6 mt-4 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning-soft-foreground"
        >
            <p className="flex min-w-0 items-start gap-2">
                <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span>{t('unsaved.body')}</span>
            </p>
            <Button type="button" size="sm" variant="outline" onClick={() => board.store.openExisting()}>
                {t('unsaved.open')}
            </Button>
        </div>
    );
}
