'use client';

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import PlanUsageLine from '@/components/ai/PlanUsageLine';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import { ROUTES } from '@/utils/constants/routes';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { useChatModel, useLessonChat } from '../../context/LessonChatContext';
import { currentChatModel } from '../../utils/chatModel.store';
import { formatVideoTime } from '../../utils/chatMarkdown.utils';
import ChatComposer from './ChatComposer';
import ChatMarkdown from './ChatMarkdown';
import ChatModelPicker from './ChatModelPicker';

const PROMPTS = ['summarize', 'explain', 'testMe'] as const;

/** How close to the bottom the learner must be for the view to follow a reply as it grows. */
const FOLLOW_WITHIN = 120;

function scrollParentOf(element: HTMLElement | null): HTMLElement | null {
    let parent = element?.parentElement ?? null;
    while (parent && !/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) parent = parent.parentElement;
    return parent;
}

export default function LessonChat() {
    const t = useTranslations('lessonOverview.chat');
    const tStream = useTranslations('generate.stream');
    const router = useRouter();
    const { state, store } = useLessonChat();
    const { seekTo, setPageNumber, getCurrentPosition } = useTopicWorkspace();
    const { load, available, sourceKind, providerReady, messages, pending, sharedPosition } = state;
    const streaming = pending?.status === 'streaming';
    const { state: model, store: modelStore } = useChatModel();
    // none on the Website test build, which has no saved providers: the chat then shows no model
    const hasConnections = (model.connections?.length ?? 0) > 0;
    const chatModel = currentChatModel(model.connections);
    const canSend = !model.saving && (!hasConnections || chatModel !== null);

    // Every visit: the provider may have been connected, or the model changed in Settings, since.
    useEffect(() => {
        void store.load();
        void modelStore.load();
    }, [store, modelStore]);

    const ask = useCallback(
        (question: string) => {
            const position = getCurrentPosition();
            follow.current = true;
            void store.send(question, position === null ? null : Math.floor(position));
        },
        [store, getCurrentPosition],
    );

    // Follow a reply while it grows, unless the learner has scrolled up to read.
    const sectionRef = useRef<HTMLElement>(null);
    const follow = useRef(false);
    useEffect(() => {
        const scroller = scrollParentOf(sectionRef.current);
        if (!scroller) return;
        const onScroll = () => {
            follow.current = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < FOLLOW_WITHIN;
        };
        scroller.addEventListener('scroll', onScroll, { passive: true });
        return () => scroller.removeEventListener('scroll', onScroll);
    }, []);
    useLayoutEffect(() => {
        const scroller = follow.current ? scrollParentOf(sectionRef.current) : null;
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
    }, [messages.length, pending?.answer, pending?.status]);

    const reply = (text: string) => (
        <div className="max-w-[88%]">
            <span className="sr-only">{t('assistant')}</span>
            <ChatMarkdown text={text} sourceKind={sourceKind} onSeek={seekTo} onGoToPage={setPageNumber} />
        </div>
    );
    const question = (text: string) => (
        <div className="max-w-[88%] self-end whitespace-pre-wrap break-words rounded-2xl bg-muted px-3.5 py-2">
            <span className="sr-only">{t('you')}</span>
            {text}
        </div>
    );

    const inConversation = messages.length > 0 || pending !== null;
    // with a provider connected but no model chosen, the box stays: the model is chosen right there
    const canAsk = load === 'ready' && available && (providerReady || hasConnections);

    return (
        <section ref={sectionRef} className="flex flex-1 flex-col border-t pt-3.5" aria-labelledby="lesson-chat-title">
            <div className="flex min-h-11 items-center justify-between gap-3">
                <h2 id="lesson-chat-title" className="text-md font-semibold">
                    {t('title')}
                </h2>
                {inConversation && (
                    <Button
                        type="button"
                        variant="outline"
                        className="h-11 px-4 text-sm-compact text-muted-foreground"
                        disabled={streaming}
                        onClick={() => void store.clear()}
                    >
                        {t('clear')}
                    </Button>
                )}
            </div>

            {state.clearFailed && (
                <p role="alert" className="text-sm text-muted-foreground">
                    {t('clearFailed')}
                </p>
            )}

            {load === 'loading' && !inConversation && (
                <Skeleton className="mt-2 h-24 w-full rounded-xl" aria-label={t('loading')} />
            )}

            {load === 'error' && (
                <div className="flex flex-wrap items-center gap-3 py-2" role="alert">
                    <span className="text-sm text-muted-foreground">{t('loadError')}</span>
                    <Button variant="outline" className="h-11 px-5" onClick={() => void store.load()}>
                        {t('retry')}
                    </Button>
                </div>
            )}

            {load === 'ready' && !available && !inConversation && (
                <p className="py-2 text-sm text-muted-foreground">{t('unavailable')}</p>
            )}

            {inConversation && (
                <div className="flex flex-col gap-3.5 pb-4 pt-2 text-md leading-relaxed">
                    {messages.map((message, index) => (
                        <div key={message.id} className="flex flex-col">
                            {message.role === 'user' ? question(message.content) : reply(message.content)}
                            {message.truncated && (
                                <div className="mt-2 space-y-2 rounded-xl border p-4" role="status">
                                    <p className="text-sm text-muted-foreground">{t('cutOff.message')}</p>
                                    {/* only the last reply can be continued */}
                                    {index === messages.length - 1 && !pending && canAsk && (
                                        <Button
                                            variant="outline"
                                            className="h-11 px-5"
                                            disabled={!canSend}
                                            onClick={() => ask(t('cutOff.question'))}
                                        >
                                            {t('cutOff.action')}
                                        </Button>
                                    )}
                                </div>
                            )}
                        </div>
                    ))}

                    {pending && (
                        <>
                            {question(pending.question)}
                            {pending.answer && reply(pending.answer)}
                            {streaming && !pending.answer && (
                                <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                                    <Spinner className="size-4" />
                                    {t('thinking')}
                                </div>
                            )}
                            {pending.status === 'failed' &&
                                pending.error &&
                                (canAsk || pending.error.code !== 'no_provider') && (
                                    <div className="space-y-2 rounded-xl border p-4" role="alert">
                                        <p className="text-sm font-medium">
                                            {pending.error.code === 'no_provider'
                                                ? t('model.choose')
                                                : tStream(`errors.${pending.error.code}`)}
                                        </p>
                                        <p className="text-sm text-muted-foreground">{pending.error.message}</p>
                                        <div className="flex flex-wrap gap-2.5">
                                            <Button
                                                variant="outline"
                                                className="h-11 px-5"
                                                disabled={!canSend}
                                                onClick={() => void store.retry()}
                                            >
                                                {t('retry')}
                                            </Button>
                                            {pending.error.code === 'signin_required' && (
                                                <Button
                                                    variant="outline"
                                                    className="h-11 px-5"
                                                    onClick={() => router.push(ROUTES.SETTING_PROVIDERS)}
                                                >
                                                    {tStream('signinAction')}
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                )}
                        </>
                    )}

                    {sharedPosition !== null && sharedPosition > 0 && sourceKind && (
                        <p className="text-sm-compact text-muted-foreground">
                            {sourceKind === 'video'
                                ? t('sharedTime', { time: formatVideoTime(sharedPosition) })
                                : t('sharedPage', { page: sharedPosition })}
                        </p>
                    )}
                </div>
            )}

            <span className="flex-1" />

            {load === 'ready' && available && (
                <div className="sticky -bottom-4 -mb-4 bg-background pb-4 pt-1">
                    {canAsk ? (
                        <>
                            {!inConversation && (
                                <div className="flex flex-wrap gap-2.5 pb-3">
                                    {PROMPTS.map((prompt) => (
                                        <Button
                                            key={prompt}
                                            type="button"
                                            variant="outline"
                                            className="h-11 px-4"
                                            disabled={!canSend}
                                            onClick={() => ask(t(`prompts.${prompt}.question`))}
                                        >
                                            {t(`prompts.${prompt}.label`)}
                                        </Button>
                                    ))}
                                </div>
                            )}
                            <ChatComposer
                                streaming={streaming}
                                canSend={canSend}
                                picker={
                                    hasConnections ? (
                                        <ChatModelPicker disabled={streaming} onChanged={() => void store.load()} />
                                    ) : undefined
                                }
                                onSend={ask}
                                onStop={() => store.stop()}
                            />
                            {chatModel && (
                                <PlanUsageLine
                                    kind={chatModel.connection.kind}
                                    layout="spread"
                                    className="px-1 pt-2 text-xs"
                                />
                            )}
                        </>
                    ) : (
                        <div className="rounded-xl border border-dashed p-5 text-center">
                            <p className="pb-3 text-sm text-muted-foreground">{t('connect.message')}</p>
                            <Button
                                variant="outline"
                                className="h-11 px-5"
                                onClick={() => router.push(ROUTES.SETTING_PROVIDERS)}
                            >
                                {t('connect.action')}
                            </Button>
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}
