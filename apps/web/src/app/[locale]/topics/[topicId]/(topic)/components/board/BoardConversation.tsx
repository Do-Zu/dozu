'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useLessonBoard } from '../../context/LessonBoardContext';
import { latestLit } from '../../utils/boardReply.utils';
import type { BoardMessage } from '../../types/lessonBoard.type';
import ErrorNotice from './ErrorNotice';
import ReplyText from './ReplyText';
import StopAnswerButton from './StopAnswerButton';

/**
 * Questions about this board and the answers to them. They stay with the board (F19) and are not the lesson chat.
 * The parts an answer lights are named in words under it, and announced once to a screen reader.
 */
export default function BoardConversation() {
    const t = useTranslations('lessonBoard.ask');
    const tb = useTranslations('lessonBoard.board');
    const { state, store } = useLessonBoard();
    const board = state.board;
    const { asking, askError } = state;
    const lit = latestLit(board?.messages ?? [], asking);
    // the parts of an answer are announced only once an answer has been written on this screen: a board that is
    // opened (or reloaded) with answers already on it shows their parts lit and named, and says nothing aloud
    const [live, setLive] = useState(false);
    const writing = asking !== null;
    useEffect(() => {
        if (writing) setLive(true);
    }, [writing]);

    // what each lit part is called: the empty box has no name until it is filled
    const names = useMemo(() => {
        if (!board) return new Map<string, string>();
        return new Map(
            board.view.parts.map((part) => [
                part.id,
                part.id === board.view.slotPartId ? (board.answer?.title ?? t('emptyBox')) : part.title,
            ]),
        );
    }, [board, t]);

    if (!board) return null;
    const litNames = (ids: string[] | undefined) => (ids ?? []).map((id) => names.get(id)).filter(Boolean).join(', ');
    const answerShown = !!board.answer;

    const showAnswer = (
        <Button type="button" variant="outline" className="mt-2 h-11 px-5" disabled={state.revealing} onClick={() => void store.reveal()}>
            {tb('showAnswer')}
        </Button>
    );

    const question = (message: BoardMessage) => (
        <li key={message.id} className="flex flex-col items-end gap-0.5">
            <span className="sr-only">{t('yourQuestion')}</span>
            {message.partId && names.has(message.partId) && (
                <span className="text-xs text-muted-foreground">{t('about', { part: names.get(message.partId)! })}</span>
            )}
            <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-muted px-4 py-2 text-sm">{message.text}</p>
        </li>
    );

    const answer = (message: BoardMessage) => (
        <li key={message.id} className="space-y-1 text-sm">
            <span className="sr-only">{t('tutor')}</span>
            <ReplyText text={message.text} />
            {message.lit && message.lit.length > 0 && <p className="text-xs text-muted-foreground">{t('lit', { parts: litNames(message.lit) })}</p>}
            {message.stopped && <p className="text-xs text-muted-foreground">{t('stopped')}</p>}
            {message.offersAnswer && !answerShown && showAnswer}
        </li>
    );

    if (board.messages.length === 0 && !asking && !askError) return null;

    return (
        <div className="flex flex-col gap-3">
            <ol aria-label={t('label')} className="flex flex-col gap-3">
                {board.messages.map((message) => (message.role === 'user' ? question(message) : answer(message)))}
                {asking && (
                    <>
                        {question({ id: asking.id, role: 'user', text: asking.question, partId: asking.partId ?? undefined, sentAt: asking.sentAt })}
                        <li className="space-y-1 text-sm" aria-busy="true">
                            <span className="sr-only">{t('tutor')}</span>
                            {asking.text && <ReplyText text={asking.text} />}
                            {asking.lit.length > 0 && <p className="text-xs text-muted-foreground">{t('lit', { parts: litNames(asking.lit) })}</p>}
                            <div className="flex items-center gap-2">
                                <p className="text-xs text-muted-foreground">{t('writing')}</p>
                                {/* the question box holds Stop while it is on screen; with the answer box on screen, Stop is here */}
                                {state.mode !== 'question' && <StopAnswerButton />}
                            </div>
                            {asking.offersAnswer && !answerShown && showAnswer}
                        </li>
                    </>
                )}
            </ol>
            {askError && (
                <ErrorNotice error={{ ...askError, message: askError.code === 'no_provider' ? askError.message : t('failed') }} />
            )}
            {/* said once when the parts an answer lights change, not with every word */}
            <p role="status" className="sr-only">
                {(live || writing) && lit.length > 0 ? t('litAnnounce', { parts: litNames(lit) }) : ''}
            </p>
        </div>
    );
}
