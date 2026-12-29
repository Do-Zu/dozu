'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import Spinner from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import VoiceModelDialog from '@/components/voice/VoiceModelDialog';
import { MicButton, RecordingStrip, VoiceNoticeLine } from '@/components/voice/VoiceParts';
import { useVoiceInput, useVoiceModel } from '@/components/voice/useVoice';
import { useLessonBoard } from '../../context/LessonBoardContext';
import { ANSWER_MAX_LENGTH, isOverLimit } from '../../utils/lessonBoard.store';

/** Counting starts this close to the limit. */
const COUNT_FROM = ANSWER_MAX_LENGTH - 40;

/**
 * "Your answer". It lives outside the board, so the board's keys (Delete, arrows, tool letters) never see what is typed
 * here. Enter checks, Shift+Enter breaks the line, and Enter that belongs to an input method's composition does nothing.
 */
export default function AnswerArea() {
    const t = useTranslations('lessonBoard.board');
    const tv = useTranslations('voiceInput');
    const { state, store } = useLessonBoard();
    const ref = useRef<HTMLTextAreaElement>(null);
    const answer = state.board?.answer ?? null;
    const typed = state.draft.trim().length > 0;
    const tried = (state.board?.answers.length ?? 0) > 0 || state.checkError !== null;
    const count = Array.from(state.draft).length;

    const voice = useVoiceModel();
    const input = useVoiceInput((text) => store.appendSpoken('answer', text));
    const recording = input.state.phase !== 'idle';
    const tooLong = isOverLimit(state.draft, ANSWER_MAX_LENGTH);

    // the box was filled meanwhile (the answer was shown): there is nothing left to say it for
    useEffect(() => {
        if (answer) input.store.cancel();
    }, [answer, input.store]);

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
            {recording && <RecordingStrip input={input} className="min-h-[76px] rounded-2xl" />}
            <div className={recording ? 'hidden' : 'relative'}>
                <Textarea
                    id="board-answer"
                    ref={ref}
                    // once the box is filled, what the learner typed stays in view to compare: the box in front of them, or their last try
                    value={answer ? state.draft || (state.board.answers.at(-1)?.text ?? '') : state.draft}
                    rows={2}
                    readOnly={state.checking || !!answer}
                    spellCheck={false}
                    placeholder={t('answerPlaceholder')}
                    className="min-h-[76px] resize-none rounded-2xl border-2 border-dashed border-brand pr-44 text-md"
                    onChange={(event) => {
                        input.store.clearNotice();
                        store.setDraft(event.target.value);
                    }}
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
                        input.store.clearNotice();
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
                        <MicButton
                            model={voice}
                            input={input}
                            label={tv('microphone')}
                            disabled={state.checking}
                        />
                        <Button
                            type="button"
                            className="h-10 px-5"
                            disabled={!typed || state.checking || tooLong}
                            onClick={() => {
                                input.store.clearNotice();
                                void store.check();
                            }}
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
                <p
                    className={tooLong ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}
                    aria-live="polite"
                >
                    {tooLong
                        ? tv('tooLong.answer', { count, max: ANSWER_MAX_LENGTH })
                        : t('count', { count, max: ANSWER_MAX_LENGTH })}
                </p>
            )}
            {!answer && <VoiceNoticeLine model={voice} input={input} target="answer" />}
            <VoiceModelDialog voice={voice} onStart={() => void input.store.start()} />
        </div>
    );
}
