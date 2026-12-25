import { useTranslations } from 'next-intl';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { QuizLength } from './quizPlay.types';
import { QUIZ_LENGTHS } from './quizSession.store';
import { useMenuFocusReturn } from './useMenuFocusReturn';

interface IProps {
    /** Null while the length remembered on the device is not read yet. */
    length: QuizLength | null;
    onSelect: (length: QuizLength) => void;
}

export default function QuizLengthMenu({ length, onSelect }: IProps) {
    const t = useTranslations('quiz.play.length');
    const focus = useMenuFocusReturn();
    const label = (value: QuizLength) => (value === 'all' ? t('all') : t('count', { count: value }));
    const shown = length ?? 10;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    ref={focus.triggerRef}
                    variant="ghost"
                    aria-label={label(shown)}
                    className={cn('h-11 px-3 text-muted-foreground', length === null && 'invisible')}
                >
                    <span className="[@container(min-width:520px)]:hidden">{shown === 'all' ? t('all') : shown}</span>
                    <span className="hidden [@container(min-width:520px)]:inline">{label(shown)}</span>
                    <ChevronDown aria-hidden />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-[170px]" onCloseAutoFocus={focus.onCloseAutoFocus}>
                <DropdownMenuRadioGroup
                    value={String(shown)}
                    onValueChange={(value) => {
                        const next = QUIZ_LENGTHS.find((item) => String(item) === value);
                        if (next === undefined) return;
                        focus.choose();
                        onSelect(next);
                    }}
                >
                    {QUIZ_LENGTHS.map((item) => (
                        <DropdownMenuRadioItem
                            key={item}
                            value={String(item)}
                            className="min-h-11 px-3 data-[state=checked]:bg-accent [&>span:first-child]:hidden"
                        >
                            {label(item)}
                        </DropdownMenuRadioItem>
                    ))}
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
