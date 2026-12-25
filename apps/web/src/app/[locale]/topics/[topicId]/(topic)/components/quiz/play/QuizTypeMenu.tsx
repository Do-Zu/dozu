import { Fragment, useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { quizPlayApi } from './quizPlay.service';
import { IQuizCounts, LessonQuizType } from './quizPlay.types';
import { useMenuFocusReturn } from './useMenuFocusReturn';

/** `due` is left out: such a quiz is started from the Overview. */
const MENU_TYPES: Exclude<LessonQuizType, 'due'>[] = ['smart', 'all', 'new', 'learning', 'review', 'weak', 'wrong'];

interface IProps {
    topicId: number;
    type: LessonQuizType;
    onSelect: (type: LessonQuizType) => void;
}

export default function QuizTypeMenu({ topicId, type, onSelect }: IProps) {
    const t = useTranslations('quiz.play');
    const [counts, setCounts] = useState<IQuizCounts | null>(null);
    const focus = useMenuFocusReturn();

    // The quiz does not wait for the counts, and the last ones stay until new ones arrive.
    const refresh = useCallback(() => {
        quizPlayApi.counts(topicId).then(setCounts, () => undefined);
    }, [topicId]);
    useEffect(refresh, [refresh]);

    return (
        <DropdownMenu onOpenChange={(open) => open && refresh()}>
            <DropdownMenuTrigger asChild>
                <Button ref={focus.triggerRef} variant="ghost" className="-ml-3 h-11 px-3 font-semibold">
                    {t(`types.${type}`)}
                    <ChevronDown aria-hidden />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="start"
                className="w-[380px] max-w-[calc(100vw-2rem)] overflow-y-auto"
                onCloseAutoFocus={focus.onCloseAutoFocus}
            >
                <DropdownMenuRadioGroup
                    value={type}
                    onValueChange={(value) => {
                        focus.choose();
                        onSelect(value as LessonQuizType);
                    }}
                >
                    {MENU_TYPES.map((item) => (
                        <Fragment key={item}>
                            <DropdownMenuRadioItem
                                value={item}
                                disabled={item !== 'smart' && counts?.[item] === 0}
                                className="min-h-11 gap-3 px-3 data-[state=checked]:bg-accent [&>span:first-child]:hidden"
                            >
                                <span className="whitespace-nowrap font-medium">{t(`types.${item}`)}</span>
                                <span className="flex-1 text-sm-compact text-muted-foreground">
                                    {t(`typeDescriptions.${item}`)}
                                </span>
                                <span className="text-muted-foreground">{item === 'smart' ? '' : counts?.[item]}</span>
                            </DropdownMenuRadioItem>
                            {item === 'smart' && <DropdownMenuSeparator className="bg-border" />}
                        </Fragment>
                    ))}
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
