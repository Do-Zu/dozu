'use client';

import { useEffect, useMemo } from 'react';
import { MessageCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Whiteboard from '@/components/whiteboard/Whiteboard';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useLessonBoard } from '../../context/LessonBoardContext';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { useBackToLesson } from '../../hooks/useBackToLesson';
import { askKeyAction } from '../../utils/askKeys.utils';
import { latestLit, stripPartMarks } from '../../utils/boardReply.utils';
import { feedbackKey } from '../../utils/followEnd.utils';
import ChatMarkdown from '../chat/ChatMarkdown';
import AnswerArea from './AnswerArea';
import AskArea from './AskArea';
import BoardConversation from './BoardConversation';
import ErrorNotice from './ErrorNotice';
import FollowArea from './FollowArea';
import ObjectionScreen from './ObjectionScreen';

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
    const asking = state.asking !== null;

    // Esc stops an answer that is coming, wherever the focus is. It never closes the board, and with no answer coming it
    // is left to the board (which clears the selection) and to the field in focus
    useEffect(() => {
        if (!asking) return;
        const onKey = (event: KeyboardEvent) => {
            if (
                event.key !== 'Escape' ||
                askKeyAction({ key: event.key, isComposing: event.isComposing, keyCode: event.keyCode }, true) !==
                    'stop'
            )
                return;
            event.preventDefault();
            event.stopPropagation();
            store.stopAnswer();
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [asking, store]);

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
    if (state.objecting) return <ObjectionScreen />;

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

    const corrections = board.objections.filter((o) => o.verdict !== 'supported' && o.correction);
    const nothingToRead =
        !state.checkError &&
        !last &&
        !answer &&
        board.messages.length === 0 &&
        !state.asking &&
        !state.askError &&
        corrections.length === 0;

    // The board and the box stay in view and take the height of the panel: what is read between them scrolls in its own area.
    // On a panel too short for that, the whole panel scrolls instead.
    return (
        <div className="flex h-full min-h-[39rem] flex-col gap-4">
            <h2 className="shrink-0 text-xl font-semibold leading-snug">{board.view.question}</h2>

            <div className="max-h-[600px] min-h-[16rem] flex-[5_1_0] overflow-hidden rounded-2xl border">
                <Whiteboard
                    board={view}
                    store={boardStore}
                    filledWith={answer?.title}
                    litIds={latestLit(board.messages, state.asking)}
                    onAskAboutPart={(partId) => store.openAsk(partId)}
                    className="size-full"
                />
            </div>

            <FollowArea
                label={t('readingLabel')}
                feedback={feedbackKey({
                    tries: board.answers.length,
                    answerTitle: answer?.title ?? null,
                    failed: state.checkError !== null,
                })}
                askingId={state.asking?.id ?? null}
                empty={nothingToRead}
            >
                {/* what the check said: one panel at a time, in the order the learner needs it */}
                <div aria-live="polite" className="flex flex-col gap-3">
                    {state.checkError && (
                        <ErrorNotice
                            error={{
                                ...state.checkError,
                                message:
                                    state.checkError.code === 'no_provider'
                                        ? state.checkError.message
                                        : t('checkFailed'),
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

                    {(board.answers.length > 1 ||
                        (board.answers.length > 0 && answer && last?.verdict !== 'right')) && (
                        <p className="text-sm-compact text-muted-foreground">
                            {t('firstTry', { text: board.answers[0].text })}
                        </p>
                    )}
                </div>

                <BoardConversation />

                {corrections.length > 0 && (
                    <div className="space-y-1 rounded-xl bg-muted px-4 py-3 text-sm">
                        <p className="font-medium">{t('correctionKept')}</p>
                        <ul className="list-disc space-y-1 pl-5">
                            {corrections.map((o) => (
                                <li key={o.id}>{o.correction}</li>
                            ))}
                        </ul>
                    </div>
                )}
            </FollowArea>

            <div className="flex shrink-0 flex-col gap-3">
                {state.mode === 'question' ? <AskArea /> : <AnswerArea />}

                <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
                    <div className="flex flex-wrap items-center gap-1">
                        {state.mode !== 'question' && (
                            <Button
                                type="button"
                                variant="ghost"
                                className="h-11 gap-2 px-4 text-muted-foreground"
                                onClick={() => store.openAsk()}
                            >
                                <MessageCircle aria-hidden />
                                {t('askBoard')}
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="ghost"
                            className="h-11 px-4 text-muted-foreground"
                            onClick={() => store.openObjection()}
                        >
                            {t('disagree')}
                        </Button>
                    </div>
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
        </div>
    );
}
