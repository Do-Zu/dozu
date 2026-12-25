import { useTranslations } from 'next-intl';
import { Ellipsis, History } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import QuizLengthMenu from './QuizLengthMenu';
import QuizTypeMenu from './QuizTypeMenu';
import { LessonQuizType, QuizLength } from './quizPlay.types';

/** What opens in place of the quiz from its top line. */
export type QuizPage = 'history' | 'edit' | 'health';

interface IProps {
    topicId: number;
    type: LessonQuizType;
    length: QuizLength | null;
    /** The question shown and how many there are; left out when no question is shown. */
    progress?: { current: number; total: number };
    onType: (type: LessonQuizType) => void;
    onLength: (length: QuizLength) => void;
    onOpen: (page: QuizPage) => void;
}

/** The one line above the quiz. A narrow panel shows History as an icon and leaves out "3 of 10". */
export default function QuizHeader({ topicId, type, length, progress, onType, onLength, onOpen }: IProps) {
    const t = useTranslations('quiz.play');

    return (
        <div className="flex flex-wrap items-center gap-1 pt-3">
            <QuizTypeMenu topicId={topicId} type={type} onSelect={onType} />
            <QuizLengthMenu length={length} onSelect={onLength} />
            <span className="flex-1" />
            {progress && (
                <span className="sr-only text-sm text-muted-foreground [@container(min-width:520px)]:not-sr-only [@container(min-width:520px)]:whitespace-nowrap [@container(min-width:520px)]:px-3">
                    {t('position', progress)}
                </span>
            )}
            <Button
                variant="ghost"
                title={t('menu.history')}
                className="h-11 px-3 text-muted-foreground"
                onClick={() => onOpen('history')}
            >
                <History aria-hidden />
                <span className="sr-only [@container(min-width:520px)]:not-sr-only">{t('menu.history')}</span>
            </Button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t('menu.more')}
                        className="-mr-3 size-11 text-muted-foreground"
                    >
                        <Ellipsis aria-hidden />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-[200px]">
                    <DropdownMenuItem className="min-h-11 px-3" onSelect={() => onOpen('edit')}>
                        {t('menu.edit')}
                    </DropdownMenuItem>
                    <DropdownMenuItem className="min-h-11 px-3" onSelect={() => onOpen('health')}>
                        {t('menu.health')}
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
}
