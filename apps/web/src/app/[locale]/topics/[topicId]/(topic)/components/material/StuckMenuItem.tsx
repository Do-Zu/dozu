import { LifeBuoy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { selectMenuRowClass } from '../../hooks/useSelectMenu';
import { useStuck } from '../../hooks/useStuck';
import type { PagePiece } from '../../utils/boardPassage.utils';

interface Props {
    selectedText: string;
    /** The start times of the transcript lines the selection begins and ends in. */
    lines: { from: number | null; to: number | null };
    /** The pages a selection in a PDF touches, with its words on each. */
    pieces: PagePiece[];
    /** Called once the board has the selection. */
    onDone: () => void;
}

/** "I'm stuck on this", with the line above it. Nothing for a lesson the whiteboard cannot read. */
export default function StuckMenuItem({ selectedText, lines, pieces, onDone }: Props) {
    const t = useTranslations('lessonBoard');
    const stuck = useStuck();

    if (!stuck) return null;

    return (
        <>
            <div aria-hidden className="my-0.5 h-px shrink-0 bg-border" />
            <Button
                variant="ghost"
                className={cn(selectMenuRowClass, 'text-info-soft-foreground hover:text-info-soft-foreground')}
                onClick={() => {
                    stuck.onSelection(selectedText, lines.from, lines.to, pieces);
                    onDone();
                }}
            >
                <LifeBuoy className="size-4" />
                {t('stuckOnThis')}
            </Button>
        </>
    );
}
