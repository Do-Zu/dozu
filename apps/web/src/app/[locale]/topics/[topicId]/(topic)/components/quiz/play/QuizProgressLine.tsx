import { cn } from '@/lib/utils';
import type { PieceState } from './quizSession.store';

const COLOURS: Record<PieceState, string> = {
    right: 'bg-success',
    wrong: 'bg-destructive',
    current: 'bg-foreground',
    todo: 'bg-border',
};

/** One piece per question. A long quiz closes the gaps, so that the pieces do not vanish. */
export default function QuizProgressLine({ pieces }: { pieces: PieceState[] }) {
    const gap = pieces.length <= 30 ? 'gap-[3px]' : pieces.length <= 80 ? 'gap-px' : 'gap-0';

    return (
        <div aria-hidden className={cn('flex h-1 overflow-hidden', gap)}>
            {pieces.map((piece, index) => (
                <span
                    key={index}
                    data-piece={piece}
                    className={cn('min-w-0 flex-1', COLOURS[piece], gap !== 'gap-0' && 'rounded-sm')}
                />
            ))}
        </div>
    );
}
