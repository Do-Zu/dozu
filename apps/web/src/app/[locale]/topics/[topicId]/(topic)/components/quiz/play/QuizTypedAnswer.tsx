import { MutableRefObject } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { IQuestionPhase } from './quizSession.store';

interface IProps {
    state: IQuestionPhase;
    fieldRef: MutableRefObject<HTMLInputElement | HTMLTextAreaElement | null>;
    onDraft: (text: string) => void;
    onCheck: () => void;
}

function SuggestedAnswer({ text }: { text: string }) {
    const t = useTranslations('quiz.play.question');
    return (
        <div className="flex flex-col gap-1.5 rounded-xl bg-muted/50 p-4">
            <div className="text-sm-compact text-muted-foreground">{t('suggestedAnswer')}</div>
            <div className="whitespace-pre-line break-words text-md leading-relaxed text-body-foreground">{text}</div>
        </div>
    );
}

/** The field of a blank or a free response, and what it looks like once checked. */
export default function QuizTypedAnswer({ state, fieldRef, onDraft, onCheck }: IProps) {
    const t = useTranslations('quiz.play.question');
    const { question, kind, status, draft, answerText, correctText, review } = state;
    const checking = status === 'checking';
    const open = !review && (status === 'answering' || checking);
    const checkButton = (className: string) => (
        <Button type="button" disabled={checking} onClick={onCheck} className={className}>
            {checking && <Loader2 aria-hidden className="animate-spin motion-reduce:animate-none" />}
            {checking ? t('checking') : t('check')}
        </Button>
    );

    if (kind === 'free') {
        return (
            <div key={question.questionId} className="flex flex-col gap-3">
                {open ? (
                    <>
                        <Textarea
                            ref={(element) => {
                                fieldRef.current = element;
                            }}
                            aria-label={t('yourAnswer')}
                            placeholder={t('freePlaceholder')}
                            value={draft}
                            readOnly={checking}
                            onChange={(event) => onDraft(event.target.value)}
                            className="min-h-[112px] px-4 py-3 md:text-base"
                        />
                        {checkButton('h-11 self-end px-[22px]')}
                    </>
                ) : (
                    <>
                        <div className="flex flex-col gap-1.5">
                            <div className="text-sm-compact text-muted-foreground">{t('yourAnswer')}</div>
                            <div className="whitespace-pre-line break-words text-base leading-relaxed">
                                {answerText}
                            </div>
                        </div>
                        <SuggestedAnswer text={correctText} />
                    </>
                )}
            </div>
        );
    }

    return (
        <div key={question.questionId} className="flex flex-col gap-3">
            <div className="flex gap-2">
                <Input
                    ref={(element) => {
                        fieldRef.current = element;
                    }}
                    aria-label={t('yourAnswer')}
                    placeholder={t('blankPlaceholder')}
                    value={draft}
                    readOnly={review || status !== 'answering'}
                    autoComplete="off"
                    onChange={(event) => onDraft(event.target.value)}
                    className={cn(
                        'h-[52px] min-w-0 flex-1 px-4 md:text-base',
                        status === 'right' && 'border-success bg-success/10',
                        status === 'wrong' && 'border-destructive bg-destructive/10',
                    )}
                />
                {open && checkButton('h-[52px] px-[22px]')}
            </div>
            {status === 'selfCheck' && <SuggestedAnswer text={correctText} />}
        </div>
    );
}
