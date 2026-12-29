'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import Spinner from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { useLessonBoard } from '../../context/LessonBoardContext';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { askKeyAction } from '../../utils/askKeys.utils';
import { OBJECTION_MAX_LENGTH } from '../../utils/lessonBoard.store';
import ChatMarkdown from '../chat/ChatMarkdown';
import ErrorNotice from './ErrorNotice';
import ReplyText from './ReplyText';
import StopAnswerButton from './StopAnswerButton';

/**
 * "I disagree", before or after answering. The tutor checks the objection against the lesson. If the lesson backs the
 * board the reply quotes it; if the board is too simple or wrong the reply says so and the correction stays with the board.
 */
export default function ObjectionScreen() {
    const t = useTranslations('lessonBoard.objection');
    const { state, store } = useLessonBoard();
    const { seekToPaused, setPageNumber } = useTopicWorkspace();
    const ref = useRef<HTMLTextAreaElement>(null);
    const result = state.objectionResult;
    const typed = state.objectionDraft.trim().length > 0;
    const sourceKind = state.board?.passage.kind ?? null;

    useEffect(() => {
        ref.current?.focus({ preventScroll: true });
    }, []);

    const supported = result?.verdict === 'supported';
    const title = result ? (supported ? t('supported') : result.verdict === 'wrong' ? t('wrong') : t('tooSimple')) : null;

    return (
        <div className="flex flex-col gap-4">
            <h2 className="text-xl font-semibold leading-snug">{t('title')}</h2>
            {state.asking && (
                // an answer is still being written and the board with its question box is not on screen: Stop is here
                <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <span>{t('answerComing')}</span>
                    <StopAnswerButton />
                </div>
            )}
            <div className="flex flex-col gap-2">
                <label htmlFor="board-objection" className="text-sm font-medium">
                    {t('label')}
                </label>
                <Textarea
                    id="board-objection"
                    ref={ref}
                    value={state.objectionDraft}
                    rows={3}
                    readOnly={state.objectionBusy}
                    spellCheck={false}
                    placeholder={t('placeholder')}
                    className="min-h-[76px] resize-none rounded-2xl text-md"
                    onChange={(event) => store.setObjectionDraft(event.target.value)}
                    onKeyDown={(event) => {
                        event.stopPropagation();
                        if (askKeyAction({ key: event.key, shiftKey: event.shiftKey, isComposing: event.nativeEvent.isComposing, keyCode: event.keyCode }, false) !== 'send') return;
                        event.preventDefault();
                        void store.submitObjection();
                    }}
                />
                {Array.from(state.objectionDraft).length >= OBJECTION_MAX_LENGTH - 60 && (
                    <p className="text-xs text-muted-foreground" aria-live="polite">
                        {Array.from(state.objectionDraft).length} / {OBJECTION_MAX_LENGTH}
                    </p>
                )}
                <div className="flex items-center gap-2">
                    <Button type="button" variant="outline" className="h-11 px-5" disabled={!typed || state.objectionBusy} onClick={() => void store.submitObjection()}>
                        {state.objectionBusy ? (
                            <>
                                <Spinner aria-hidden className="size-4" />
                                {t('checking')}
                            </>
                        ) : (
                            t('check')
                        )}
                    </Button>
                    {state.objectionBusy && (
                        <Button type="button" variant="ghost" className="h-11 px-4" onClick={() => store.closeObjection()}>
                            {t('stop')}
                        </Button>
                    )}
                </div>
            </div>

            <div aria-live="polite" className="flex flex-col gap-3">
                {state.objectionError && <ErrorNotice error={{ ...state.objectionError, message: state.objectionError.code === 'no_provider' ? state.objectionError.message : t('failed') }} />}
                {result && (
                    <div className="space-y-2 rounded-xl bg-muted px-4 py-3 text-sm">
                        <p>
                            <strong>{title}</strong>
                        </p>
                        {result.reply ? <ReplyText text={result.reply} /> : <p>{t('plain')}</p>}
                        {supported && result.quote && !result.reply?.includes(result.quote) && (
                            <div className="space-y-1">
                                <div>
                                    {result.at && (
                                        <ChatMarkdown
                                            text={t('atQuote', { at: sourceKind === 'pdf' && !/^p/i.test(result.at) ? `[p. ${result.at}]` : `[${result.at}]` })}
                                            sourceKind={sourceKind}
                                            onSeek={seekToPaused}
                                            onGoToPage={setPageNumber}
                                        />
                                    )}
                                </div>
                                <blockquote className="border-l-2 pl-3 italic">{result.quote}</blockquote>
                            </div>
                        )}
                        {!supported && result.correction && (
                            <p>
                                <strong>{t('correction')}</strong> {result.correction}
                            </p>
                        )}
                    </div>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
                {result ? (
                    <>
                        <Button type="button" className="h-11 px-5" onClick={() => store.closeObjection()}>
                            {supported ? t('back') : t('keepGoing')}
                        </Button>
                        <Button type="button" variant="outline" className="h-11 px-5" onClick={() => (supported ? void store.stillDisagree() : void store.close())}>
                            {supported ? t('stillDisagree') : t('closeBoard')}
                        </Button>
                    </>
                ) : (
                    <Button type="button" variant="outline" className="h-11 px-5" onClick={() => store.closeObjection()}>
                        {t('back')}
                    </Button>
                )}
            </div>
            {result && <p className="text-sm-compact text-muted-foreground">{supported ? t('supportedNote') : t('doubtedNote')}</p>}
        </div>
    );
}
