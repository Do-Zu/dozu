'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import Spinner from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { useLessonBoard } from '../../context/LessonBoardContext';
import { ANSWER_MAX_LENGTH } from '../../utils/lessonBoard.store';

/** Counting starts this close to the limit. */
const COUNT_FROM = ANSWER_MAX_LENGTH - 40;

/**
 * "Your answer". It lives outside the board, so the board's keys (Delete, arrows, tool letters) never see what is typed
 * here. Enter checks, Shift+Enter breaks the line, and Enter that belongs to an input method's composition does nothing.
 */
export default function AnswerArea() {
    const t = useTranslations('lessonBoard.board');
    const { state, store } = useLessonBoard();
    const ref = useRef<HTMLTextAreaElement>(null);
    const answer = state.board?.answer ?? null;
    const typed = state.draft.trim().length > 0;
    const tried = (state.board?.answers.length ?? 0) > 0 || state.checkError !== null;
    const count = Array.from(state.draft).length;

    // the learner came back from the question box, whose button is gone now: focus goes to the box they came back to
    const wantsFocus = state.focusAnswer;
    useEffect(() => {
        if (!wantsFocus) return;
        ref.current?.focus({ preventScroll: true });
        store.answerFocused();
    }, [wantsFocus, store]);

    if (!state.board) return null;

    return (
        <div className="flex flex-col gap-2">
            <label htmlFor="board-answer" className="text-sm font-medium">
                {t('yourAnswer')}
            </label>
            <div className="relative">
                <Textarea
                    id="board-answer"
                    ref={ref}
                    // once the box is filled, what the learner typed stays in view to compare: the box in front of them, or their last try
                    value={answer ? state.draft || (state.board.answers.at(-1)?.text ?? '') : state.draft}
                    rows={2}
                    readOnly={state.checking || !!answer}
                    spellCheck={false}
                    placeholder={t('answerPlaceholder')}
                    className="min-h-[76px] resize-none rounded-2xl border-2 border-dashed border-brand pr-32 text-md"
                    onChange={(event) => store.setDraft(event.target.value)}
                    onKeyDown={(event) => {
                        // Enter that ends an input method's character (Vietnamese Telex and VNI, for one) is not a press of Check
                        if (
                            event.key !== 'Enter' ||
                            event.shiftKey ||
                            event.nativeEvent.isComposing ||
                            event.keyCode === 229
                        )
                            return;
                        event.preventDefault();
                        void store.check();
                    }}
                />
                {!answer && (
                    <div className="absolute bottom-2 right-2 flex items-center gap-2">
                        {state.checking && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-9 px-3"
                                onClick={() => store.cancelCheck()}
                            >
                                {t('stopChecking')}
                            </Button>
                        )}
                        <Button
                            type="button"
                            className="h-10 px-5"
                            disabled={!typed || state.checking}
                            onClick={() => void store.check()}
                        >
                            {state.checking ? (
                                <>
                                    <Spinner aria-hidden className="size-4" />
                                    {t('checking')}
                                </>
                            ) : tried ? (
                                t('tryAgain')
                            ) : (
                                t('check')
                            )}
                        </Button>
                    </div>
                )}
            </div>
            {!answer && count >= COUNT_FROM && (
                <p className="text-xs text-muted-foreground" aria-live="polite">
                    {t('count', { count, max: ANSWER_MAX_LENGTH })}
                </p>
            )}
        </div>
    );
}
