import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import QuizActions from './QuizActions';
import QuizChoices from './QuizChoices';
import QuizTypedAnswer from './QuizTypedAnswer';
import { ADVANCE_DELAY_MS, IQuestionPhase, QuizSession } from './quizSession.store';

interface IProps {
    state: IQuestionPhase;
    session: QuizSession;
    mayFocus: () => boolean;
}

/** Moves the focus along with the quiz. Every move asks `mayFocus` first. */
function useQuestionFocus(state: IQuestionPhase, mayFocus: () => boolean) {
    const headingRef = useRef<HTMLHeadingElement>(null);
    const fieldRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
    const nextRef = useRef<HTMLButtonElement>(null);
    const { quizKey, position, status, kind, review, advancing, hintShown, explanationShown } = state;
    const waitsForNext = state.canNext && !advancing && !review;

    useEffect(() => {
        if (!mayFocus()) return;
        // Scrolling to Next could push the start of a long explanation out of view.
        if (waitsForNext) nextRef.current?.focus({ preventScroll: true });
        else if (kind !== 'choice' && status === 'answering' && !review) fieldRef.current?.focus();
        // The focused button has gone, or a menu has left the focus on the quiz as a whole: the question takes it,
        // and a screen reader reads it.
        else if (document.activeElement?.matches('body, [data-quiz-root]')) headingRef.current?.focus();
    }, [quizKey, position, status, kind, review, advancing, hintShown, explanationShown, waitsForNext, mayFocus]);

    return { headingRef, fieldRef, nextRef };
}

export default function QuizQuestion({ state, session, mayFocus }: IProps) {
    const t = useTranslations('quiz.play.question');
    const { headingRef, fieldRef, nextRef } = useQuestionFocus(state, mayFocus);
    const { question, kind, status } = state;
    const answering = status === 'answering' || status === 'checking' || status === 'selfCheck';
    const explanation = state.explanationShown ? question.explain : null;
    const missedBlank = kind === 'blank' && status === 'wrong';
    const announcement = {
        answering: '',
        checking: '',
        selfCheck: t('checkFailed'),
        right: t('correct'),
        wrong: t('wrong'),
    }[status];

    return (
        <div className="flex flex-col gap-5 pt-8 [@container(min-width:520px)]:gap-6">
            {state.practice && <p className="text-sm text-muted-foreground">{t('practice')}</p>}
            <h2
                ref={headingRef}
                tabIndex={-1}
                className="whitespace-pre-line text-pretty break-words text-[22px] font-semibold leading-[1.4] focus:outline-none"
            >
                {question.questionText}
            </h2>

            {kind === 'choice' ? (
                <QuizChoices state={state} onChoose={session.choose} />
            ) : (
                <QuizTypedAnswer
                    state={state}
                    fieldRef={fieldRef}
                    onDraft={session.setDraft}
                    onCheck={() => void session.check()}
                />
            )}

            {answering && state.hintShown && (
                <div className="rounded-xl bg-muted/50 p-4 text-md leading-relaxed text-body-foreground">
                    {question.hint}
                </div>
            )}
            {(explanation || missedBlank) && (
                <div className="flex flex-col gap-1.5 whitespace-pre-line break-words rounded-xl bg-muted/50 p-4 text-md leading-relaxed text-body-foreground">
                    {missedBlank && <p className="font-medium">{t('theAnswerIs', { answer: state.correctText })}</p>}
                    {explanation && <p>{explanation}</p>}
                </div>
            )}
            {status === 'selfCheck' && <p className="text-md text-body-foreground">{t('checkFailed')}</p>}

            <QuizActions state={state} session={session} nextRef={nextRef} />

            {state.advancing && (
                <div aria-hidden className="h-0.5 overflow-hidden rounded-full bg-border">
                    <div
                        key={question.questionId}
                        data-testid="time-left"
                        className="size-full origin-left animate-quiz-advance bg-success motion-reduce:animate-none"
                        style={{ animationDuration: `${ADVANCE_DELAY_MS}ms` }}
                    />
                </div>
            )}

            {/* Always here, so that a screen reader is already listening when the text changes. */}
            <p role="status" aria-live="polite" className="sr-only">
                {announcement}
            </p>
        </div>
    );
}
