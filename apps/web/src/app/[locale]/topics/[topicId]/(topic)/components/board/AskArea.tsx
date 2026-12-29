'use client';

import { useEffect, useRef } from 'react';
import { ArrowUp, Square, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import VoiceModelDialog from '@/components/voice/VoiceModelDialog';
import { MicButton, RecordingStrip, VoiceNoticeLine } from '@/components/voice/VoiceParts';
import { useVoiceInput, useVoiceModel } from '@/components/voice/useVoice';
import { useLessonBoard } from '../../context/LessonBoardContext';
import { askKeyAction } from '../../utils/askKeys.utils';
import { ASK_MAX_LENGTH, isOverLimit } from '../../utils/lessonBoard.store';

const COUNT_FROM = ASK_MAX_LENGTH - 60;

/**
 * The question box, in the place of the answer box (one text field at a time). It lives outside the board, so the
 * board's keys never see what is typed here. Enter sends, and an Enter that ends an input method's character
 * (Vietnamese Telex and VNI, for one) does nothing. Esc stops the answer; it never closes the board or clears the text.
 */
export default function AskArea() {
    const t = useTranslations('lessonBoard.ask');
    const tv = useTranslations('voiceInput');
    const { state, store } = useLessonBoard();
    const ref = useRef<HTMLInputElement>(null);
    const board = state.board;
    const asking = state.asking !== null;
    const typed = state.askDraft.trim().length > 0;
    const count = Array.from(state.askDraft).length;
    const scopeTitle = board?.view.parts.find((part) => part.id === state.askScope);
    const scopeName = scopeTitle
        ? scopeTitle.id === board?.view.slotPartId
            ? (board?.answer?.title ?? t('emptyBox'))
            : scopeTitle.title
        : null;

    const voice = useVoiceModel();
    const input = useVoiceInput((text) => store.appendSpoken('question', text));
    const recording = input.state.phase !== 'idle';
    const tooLong = isOverLimit(state.askDraft, ASK_MAX_LENGTH);

    // the learner came here to type
    useEffect(() => {
        ref.current?.focus({ preventScroll: true });
    }, [state.askScope]);

    if (!board) return null;

    const placeholder = asking ? t('placeholderMore') : scopeName ? t('placeholderPart', { part: scopeName }) : t('placeholder');

    return (
        <div className="flex flex-col gap-1">
            <div className="flex items-center gap-3">
                <Button type="button" variant="outline" className="h-11 shrink-0 px-4" onClick={() => store.backToAnswer()}>
                    {t('backToAnswer')}
                </Button>
                {recording && (
                    <div className="min-w-0 flex-1">
                        <RecordingStrip input={input} className="min-h-12 rounded-3xl" />
                    </div>
                )}
                <div
                    className={
                        recording
                            ? 'hidden'
                            : 'flex min-w-0 flex-1 items-center gap-2 rounded-3xl border bg-background py-1 pl-2 pr-1 focus-within:ring-2 focus-within:ring-ring'
                    }
                >
                    {scopeName && !asking && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-info-soft py-1 pl-3 pr-1 text-sm font-medium text-info-soft-foreground">
                            {t('about', { part: scopeName })}
                            <button
                                type="button"
                                aria-label={t('removeScope')}
                                title={t('removeScope')}
                                className="inline-flex size-6 items-center justify-center rounded-full hover:bg-background/60"
                                onClick={() => store.clearAskScope()}
                            >
                                <X aria-hidden className="size-3.5" />
                            </button>
                        </span>
                    )}
                    <input
                        ref={ref}
                        id="board-question"
                        type="text"
                        value={state.askDraft}
                        placeholder={placeholder}
                        aria-label={placeholder}
                        autoComplete="off"
                        spellCheck={false}
                        className="h-10 min-w-0 flex-1 bg-transparent px-2 text-base outline-none placeholder:text-muted-foreground md:text-sm"
                        onChange={(event) => {
                            input.store.clearNotice();
                            store.setAskDraft(event.target.value);
                        }}
                        onKeyDown={(event) => {
                            // typing here is never a shortcut of the page or the board
                            event.stopPropagation();
                            // an Enter or Esc that ends an input method's character is not a send or a Stop
                            const action = askKeyAction({ key: event.key, shiftKey: event.shiftKey, isComposing: event.nativeEvent.isComposing, keyCode: event.keyCode }, asking);
                            if (action === 'none') return;
                            event.preventDefault();
                            input.store.clearNotice();
                            if (action === 'stop') store.stopAnswer();
                            else void store.ask();
                        }}
                    />
                    {asking && (
                        <Button type="button" className="h-10 shrink-0 gap-1.5 px-4" onClick={() => store.stopAnswer()}>
                            <Square aria-hidden className="size-3.5 fill-current" />
                            {t('stop')}
                        </Button>
                    )}
                    <MicButton model={voice} input={input} label={tv('microphoneQuestion')} />
                    {(!asking || typed) && (
                        <Button
                            type="button"
                            size="icon"
                            className="size-10 shrink-0 rounded-full"
                            aria-label={t('send')}
                            title={t('send')}
                            disabled={!typed || tooLong}
                            onClick={() => {
                                input.store.clearNotice();
                                void store.ask();
                            }}
                        >
                            <ArrowUp aria-hidden />
                        </Button>
                    )}
                </div>
            </div>
            {count >= COUNT_FROM && (
                <p
                    className={tooLong ? 'text-right text-xs text-destructive' : 'text-right text-xs text-muted-foreground'}
                    aria-live="polite"
                >
                    {tooLong
                        ? tv('tooLong.question', { count, max: ASK_MAX_LENGTH })
                        : t('count', { count, max: ASK_MAX_LENGTH })}
                </p>
            )}
            <VoiceNoticeLine model={voice} input={input} target="question" />
            <VoiceModelDialog voice={voice} onStart={() => void input.store.start()} />
        </div>
    );
}
