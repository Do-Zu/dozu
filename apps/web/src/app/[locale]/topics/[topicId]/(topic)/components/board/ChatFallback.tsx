'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import Spinner from '@/components/ui/spinner';
import { useLessonBoard } from '../../context/LessonBoardContext';
import { useLessonChat } from '../../context/LessonChatContext';
import { useBackToLesson } from '../../hooks/useBackToLesson';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { replyTo } from '../../utils/lessonChat.store';
import ChatMarkdown from '../chat/ChatMarkdown';
import ErrorNotice from './ErrorNotice';

/**
 * F5, F6 and a board that failed its checks twice: the answer comes from the lesson chat, once, with the question the
 * learner's choices make. It is the chat's own conversation, so it is there when the learner opens the Chat tab.
 */
export default function ChatFallback() {
    const t = useTranslations('lessonBoard.chat');
    const tStream = useTranslations('generate.stream');
    const { state, store } = useLessonBoard();
    const { state: chat, store: chatStore } = useLessonChat();
    const { seekTo, setPageNumber } = useTopicWorkspace();
    const back = useBackToLesson();
    const asked = useRef<unknown>(null);
    /** The question this screen sent: only its reply is shown here. */
    const [sent, setSent] = useState<string | null>(null);
    const request = state.request;
    // the chat writes one reply at a time and drops a question sent meanwhile
    const busy = chat.pending?.status === 'streaming';

    // one question for each time the learner lands here; a second press of the same button is the chat's own retry
    useEffect(() => {
        // while another reply is coming this one waits: it is sent when that one ends
        if (!request || asked.current === request || busy) return;
        asked.current = request;
        void chatStore.load();
        const text = request.passage.kind === 'pdf' && request.passage.text ? request.passage.text.slice(0, 300) : '';
        const question = text
            ? t('questionSelected', { label: request.label, text })
            : request.confusion.trim()
              ? t('questionWith', { label: request.label, confusion: request.confusion.trim() })
              : t('question', { label: request.label });
        setSent(question);
        void chatStore.send(question, state.pausedAt === null ? null : Math.floor(state.pausedAt));
    }, [request, busy, chatStore, state.pausedAt, t]);

    const { answer, pending } = replyTo(chat, sent);
    const streaming = pending?.status === 'streaming';
    const thinking = sent === null ? busy : streaming && !answer;
    const title =
        state.chatReason === 'term'
            ? t('titleTerm')
            : state.chatReason === 'failed_checks'
              ? t('titleFailed')
              : t('titleBetter');

    return (
        <div className="flex flex-col items-start gap-4">
            <h2 className="text-xl font-semibold">{title}</h2>
            {state.chatReason === 'failed_checks' && <p className="text-md text-muted-foreground">{t('bodyFailed')}</p>}

            {thinking && (
                <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Spinner aria-hidden className="size-4" />
                    {t('thinking')}
                </p>
            )}
            {answer && (
                <div className="w-full max-w-prose text-md leading-relaxed">
                    <ChatMarkdown
                        text={answer}
                        sourceKind={chat.sourceKind}
                        onSeek={seekTo}
                        onGoToPage={setPageNumber}
                    />
                </div>
            )}
            {pending?.status === 'failed' && pending.error && (
                <ErrorNotice error={pending.error}>
                    <div className="pt-2">
                        <Button
                            type="button"
                            variant="outline"
                            className="h-11 px-5"
                            onClick={() => void chatStore.retry()}
                        >
                            {tStream('retry')}
                        </Button>
                    </div>
                </ErrorNotice>
            )}

            <div className="flex flex-wrap gap-2.5">
                {streaming && (
                    <Button type="button" variant="outline" className="h-11 px-5" onClick={() => chatStore.stop()}>
                        {t('stop')}
                    </Button>
                )}
                <Button
                    type="button"
                    className="h-11 px-5"
                    onClick={() => {
                        // a reply to another question is not this screen's to stop
                        if (streaming) chatStore.stop();
                        void store.close();
                        back.go();
                    }}
                >
                    {t('back', { label: back.label })}
                </Button>
                {state.chatReason !== 'term' && (
                    <Button
                        type="button"
                        variant="outline"
                        className="h-11 px-5"
                        disabled={streaming}
                        onClick={() => void store.makeAnyway()}
                    >
                        {state.chatReason === 'failed_checks' ? t('tryBoard') : t('makeAnyway')}
                    </Button>
                )}
            </div>
        </div>
    );
}
