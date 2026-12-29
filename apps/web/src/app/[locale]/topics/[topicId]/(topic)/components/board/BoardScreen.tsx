'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import Whiteboard from '@/components/whiteboard/Whiteboard';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useLessonBoard } from '../../context/LessonBoardContext';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { useBackToLesson } from '../../hooks/useBackToLesson';
import { stripPartMarks } from '../../utils/boardReply.utils';
import ChatMarkdown from '../chat/ChatMarkdown';
import AnswerArea from './AnswerArea';
import ErrorNotice from './ErrorNotice';

/** F17: after this many tries that are not right the button comes beside the reply. */
const TRIES_BEFORE_OFFER = 2;

/** The board with its question, the learner's answer box and the verdict. Steps 4 and 5 add their parts around it. */
export default function BoardScreen() {
    const t = useTranslations('lessonBoard.board');
    const { state, store } = useLessonBoard();
    const { seekToPaused, setPageNumber } = useTopicWorkspace();
    const back = useBackToLesson();
    const board = state.board;
    const boardStore = store.getBoardStore();

    const answer = board?.answer ?? null;
    // the empty box takes the text and the place of the answer once the box is filled; before that it holds nothing
    const view = useMemo(() => {
        if (!board) return null;
        if (!answer) return board.view;
        return {
            ...board.view,
            parts: board.view.parts.map((part) =>
                part.id === board.view.slotPartId ? { ...part, title: answer.title, at: answer.at } : part,
            ),
        };
    }, [board, answer]);

    if (!board || !view || !boardStore) return null;

    const sourceKind = board.passage.kind;
    const last = board.answers.at(-1);
    const misses = board.answers.filter((a) => a.verdict !== 'right').length;
    const offerAnswer = !answer && misses >= TRIES_BEFORE_OFFER;
    const reveal = () => void store.reveal();
    const showAnswerButton = (
        <Button
            type="button"
            variant="outline"
            className="h-11 shrink-0 px-5"
            disabled={state.revealing}
            onClick={reveal}
        >
            {t('showAnswer')}
        </Button>
    );
    const markdown = (text: string) => (
        <ChatMarkdown
            text={stripPartMarks(text)}
            sourceKind={sourceKind}
            onSeek={seekToPaused}
            onGoToPage={setPageNumber}
        />
    );

    return (
        <div className="flex flex-col gap-4">
            <h2 className="text-xl font-semibold leading-snug">{board.view.question}</h2>

            <div className="h-[clamp(340px,56vh,600px)] shrink-0 overflow-hidden rounded-2xl border">
                <Whiteboard board={view} store={boardStore} filledWith={answer?.title} className="size-full" />
            </div>

            {/* what the check said: one panel at a time, in the order the learner needs it */}
            <div aria-live="polite" className="flex flex-col gap-3">
                {state.checkError && (
                    <ErrorNotice
                        error={{
                            ...state.checkError,
                            message:
                                state.checkError.code === 'no_provider' ? state.checkError.message : t('checkFailed'),
                        }}
                    >
                        {!answer && <div className="pt-2">{showAnswerButton}</div>}
                    </ErrorNotice>
                )}

                {last && !answer && !state.checkError && (
                    <div
                        className={cn(
                            'flex flex-wrap items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm',
                            last.verdict === 'right'
                                ? 'bg-success-soft text-success-soft-foreground'
                                : 'bg-warning-soft text-warning-soft-foreground',
                        )}
                    >
                        <div className="min-w-0 flex-1 space-y-1">
                            <p>
                                <strong>{t(`verdict.${last.verdict}`)}</strong>
                            </p>
                            {last.reply ? markdown(last.reply) : <p>{t('plainReply')}</p>}
                        </div>
                        {offerAnswer && showAnswerButton}
                    </div>
                )}

                {last && answer && last.verdict === 'right' && (
                    <div className="space-y-1 rounded-xl bg-success-soft px-4 py-3 text-sm text-success-soft-foreground">
                        <p>
                            <strong>{t('verdict.right')}</strong>
                        </p>
                        {last.reply && markdown(last.reply)}
                    </div>
                )}

                {answer && (
                    <div className="space-y-2 rounded-xl bg-info-soft px-4 py-3 text-sm text-info-soft-foreground">
                        <p>
                            <strong>{t('shownTitle')}</strong> {answer.idea.join(' ')}
                        </p>
                        <div>{markdown(t('shownFrom', { at: `[${answer.at}]` }))}</div>
                        {answer.quote && (
                            <blockquote className="border-l-2 border-info-border pl-3 italic">
                                {answer.quote}
                            </blockquote>
                        )}
                    </div>
                )}

                {(board.answers.length > 1 || (board.answers.length > 0 && answer && last?.verdict !== 'right')) && (
                    <p className="text-sm-compact text-muted-foreground">
                        {t('firstTry', { text: board.answers[0].text })}
                    </p>
                )}
            </div>

            <AnswerArea />

            <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
                {answer ? (
                    <Button
                        type="button"
                        className="h-11 px-5"
                        onClick={() => {
                            void store.close();
                            back.go();
                        }}
                    >
                        {t('back')}
                    </Button>
                ) : offerAnswer || state.checkError ? (
                    // the button is already beside the reply, or in the notice of a failed check
                    <span />
                ) : (
                    <Button
                        type="button"
                        variant="ghost"
                        className="h-11 px-4 text-muted-foreground"
                        disabled={state.revealing}
                        onClick={reveal}
                    >
                        {t('showAnswer')}
                    </Button>
                )}
                {state.saveFailed && (
                    <p role="status" className="text-sm-compact text-muted-foreground">
                        {t('saveFailed')}
                    </p>
                )}
            </div>
        </div>
    );
}
