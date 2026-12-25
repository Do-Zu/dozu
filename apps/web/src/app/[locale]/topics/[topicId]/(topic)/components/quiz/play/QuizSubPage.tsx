import { ReactNode, useEffect, useRef } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface IProps {
    title: string;
    /** Where the content has a title of its own. */
    hideTitle?: boolean;
    backLabel: string;
    onBack: () => void;
    children: ReactNode;
}

/** What opens in place of the quiz: a back arrow, a title and the content. */
export default function QuizSubPage({ title, hideTitle, backLabel, onBack, children }: IProps) {
    const backRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        // What was pressed to get here has gone.
        if (document.activeElement === document.body) backRef.current?.focus({ preventScroll: true });
    }, []);

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <div className="-ml-3 flex items-center gap-1 pt-3">
                <Button
                    ref={backRef}
                    variant="ghost"
                    size="icon"
                    aria-label={backLabel}
                    title={backLabel}
                    className="size-11 text-muted-foreground"
                    onClick={onBack}
                >
                    <ChevronLeft aria-hidden />
                </Button>
                <h2 className={cn('text-base font-semibold', hideTitle && 'sr-only')}>{title}</h2>
            </div>
            <div className="h-px shrink-0 bg-border" />
            <div className="min-h-0 flex-1">{children}</div>
        </div>
    );
}
