'use client';

import { LifeBuoy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useStuck } from '../../hooks/useStuck';

/** "I'm stuck here": under the video, above the PDF. Nothing is drawn when the setting is off or the lesson has no readable text. */
export default function StuckButton({ className }: { className?: string }) {
    const t = useTranslations('lessonBoard');
    const stuck = useStuck();
    if (!stuck) return null;
    return (
        <Button
            type="button"
            variant="outline"
            className={className ?? 'mt-3 h-11 self-start px-5'}
            onClick={() => stuck.here()}
        >
            <LifeBuoy aria-hidden />
            {t('stuckHere')}
        </Button>
    );
}
