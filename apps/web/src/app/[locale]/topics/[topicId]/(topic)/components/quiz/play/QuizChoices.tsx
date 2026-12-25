import { useTranslations } from 'next-intl';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { IQuestionPhase } from './quizSession.store';

interface IProps {
    state: IQuestionPhase;
    onChoose: (index: number) => void;
}

/** The choices with their number keys. Once answered they stay, marked, and do nothing. */
export default function QuizChoices({ state, onChoose }: IProps) {
    const t = useTranslations('quiz.play.question');
    const { question, choices, status, answerIndex, review } = state;
    const graded = status === 'right' || status === 'wrong';

    return (
        <div className="flex flex-col gap-2.5">
            {choices.map((choice, position) => {
                const right = graded && choice.index === question.correctIndex;
                const wrong = status === 'wrong' && choice.index === answerIndex;
                return (
                    <button
                        // A new question must not inherit a focused button, which Enter would then press.
                        key={`${question.questionId}:${choice.index}`}
                        type="button"
                        aria-disabled={graded || review || undefined}
                        onClick={() => onChoose(choice.index)}
                        className={cn(
                            'flex min-h-[52px] w-full items-center gap-3.5 rounded-xl border px-4 py-3 text-left text-base leading-snug ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                            !graded && !review && 'hover:bg-accent',
                            graded && !right && !wrong && 'text-muted-foreground',
                            (graded || review) && 'cursor-default',
                            right && 'border-success bg-success/10',
                            wrong && 'border-destructive bg-destructive/10',
                        )}
                    >
                        <span
                            className={cn(
                                'w-3.5 shrink-0 text-sm-compact text-muted-foreground',
                                right && 'text-success-text',
                                wrong && 'text-destructive-text',
                            )}
                        >
                            {position + 1}
                        </span>
                        <span className="min-w-0 flex-1 break-words">{choice.text}</span>
                        {right && (
                            <span className="flex shrink-0 text-success-text">
                                <Check aria-hidden className="size-[18px]" strokeWidth={2.5} />
                                <span className="sr-only">{t('rightChoice')}</span>
                            </span>
                        )}
                        {wrong && (
                            <span className="flex shrink-0 text-destructive-text">
                                <X aria-hidden className="size-[18px]" strokeWidth={2.5} />
                                <span className="sr-only">{t('wrongChoice')}</span>
                            </span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}
