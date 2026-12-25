import { RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { Check, ChevronLeft, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { IQuestionPhase, QuizSession } from './quizSession.store';

interface IProps {
    state: IQuestionPhase;
    session: QuizSession;
    nextRef: RefObject<HTMLButtonElement>;
}

/** The row under the answer: Back on the left; the hint, the verdict and what can be done next on the right. */
export default function QuizActions({ state, session, nextRef }: IProps) {
    const t = useTranslations('quiz.play.question');
    const { status, review } = state;
    const graded = status === 'right' || status === 'wrong';

    return (
        <div className="flex min-h-11 flex-wrap items-center gap-2">
            {state.canBack && (
                <Button variant="ghost" className="-ml-3 h-11 px-3 text-muted-foreground" onClick={session.back}>
                    <ChevronLeft aria-hidden />
                    {t('back')}
                </Button>
            )}
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                {!review && status === 'answering' && state.canHint && (
                    <Button variant="ghost" className="h-11 px-3 text-muted-foreground" onClick={session.showHint}>
                        {t('hint')}
                    </Button>
                )}
                {graded && (
                    <div
                        className={cn(
                            'mr-3 flex items-center gap-2 text-base font-semibold',
                            status === 'right' ? 'text-success-text' : 'text-destructive-text',
                        )}
                    >
                        {status === 'right' ? (
                            <Check aria-hidden className="size-[18px]" strokeWidth={2.5} />
                        ) : (
                            <X aria-hidden className="size-[18px]" strokeWidth={2.5} />
                        )}
                        {status === 'right' ? t('correct') : t('wrong')}
                    </div>
                )}
                {state.canGuess && (
                    <Button
                        variant="outline"
                        aria-pressed={state.guessed}
                        className={cn('h-11 px-[18px]', state.guessed && 'border-border-strong bg-accent')}
                        onClick={session.toggleGuessed}
                    >
                        {state.guessed ? t('markedAsGuess') : t('guessed')}
                    </Button>
                )}
                {state.canExplain && (
                    <Button variant="outline" className="h-11 px-[18px]" onClick={session.showExplanation}>
                        {t('why')}
                    </Button>
                )}
                {!review && status === 'selfCheck' && (
                    <>
                        <Button variant="outline" className="h-11 px-[18px]" onClick={() => session.selfMark(false)}>
                            {t('selfWrong')}
                        </Button>
                        <Button variant="outline" className="h-11 px-[18px]" onClick={() => session.selfMark(true)}>
                            {t('selfRight')}
                        </Button>
                    </>
                )}
                {state.canNext && !state.advancing && (
                    <Button ref={nextRef} className="h-11 px-[22px]" onClick={session.next}>
                        {t('next')}
                    </Button>
                )}
            </div>
        </div>
    );
}
