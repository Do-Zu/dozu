'use client';

import { Square } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useLessonBoard } from '../../context/LessonBoardContext';

/** Stop for an answer that is being written, on a screen that has no question box to hold it. Esc does the same. */
export default function StopAnswerButton() {
    const t = useTranslations('lessonBoard.ask');
    const { store } = useLessonBoard();
    return (
        <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 px-3" onClick={() => store.stopAnswer()}>
            <Square aria-hidden className="size-3 fill-current" />
            {t('stop')}
        </Button>
    );
}
