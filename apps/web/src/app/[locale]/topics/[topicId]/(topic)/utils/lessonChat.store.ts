import { createSseParser, GenerateErrorCode, readHttpError, SERVER_ERROR_CODES } from '@/hooks/generate/generateStream';
import { ILessonChatView, LessonChatRole, LessonChatSourceKind } from '../types/lessonChat.type';

/**
 * The state of one lesson's chat, with no React in it. It lives above the lesson's tabs, so a reply keeps streaming
 * while the learner is on another tab. A failed reply is never sent again by itself: the Provider bills every request.
 */

export interface IChatMessage {
    id: string;
    role: LessonChatRole;
    content: string;
    /** A reply that stopped at the model's length limit. */
    truncated?: boolean;
}

export interface IChatPending {
    question: string;
    answer: string;
    status: 'streaming' | 'failed';
    error: { message: string; code: GenerateErrorCode } | null;
    /** The video time or PDF page sent with the question. */
    position: number | null;
}

export interface ILessonChatState {
    load: 'loading' | 'ready' | 'error';
    available: boolean;
    sourceKind: LessonChatSourceKind | null;
    providerReady: boolean;
    messages: IChatMessage[];
    /** The question being answered, or the one whose reply failed. */
    pending: IChatPending | null;
    /** The video time or page sent with the last question asked here. */
    sharedPosition: number | null;
    clearFailed: boolean;
}

export interface ILessonChatStoreConfig {
    getChat: () => Promise<ILessonChatView>;
    clearChat: () => Promise<void>;
    streamUrl: string;
    headers?: () => Record<string, string>;
    fetch?: typeof fetch;
}

const INITIAL: ILessonChatState = {
    load: 'loading',
    available: false,
    sourceKind: null,
    providerReady: false,
    messages: [],
    pending: null,
    sharedPosition: null,
    clearFailed: false,
};

const isServerCode = (code: unknown): code is (typeof SERVER_ERROR_CODES)[number] =>
    typeof code === 'string' && (SERVER_ERROR_CODES as readonly string[]).includes(code);

/**
 * What the conversation holds for one question: its reply while it is written or after it failed, or the reply that was
 * kept. Nothing of any other question. `question` is null until it has been sent.
 */
export function replyTo(
    state: Pick<ILessonChatState, 'messages' | 'pending'>,
    question: string | null,
): { answer: string; pending: IChatPending | null } {
    if (question === null) return { answer: '', pending: null };
    const text = question.trim();
    if (state.pending?.question === text) return { answer: state.pending.answer, pending: state.pending };
    const asked = state.messages.map((m) => m.role === 'user' && m.content === text).lastIndexOf(true);
    const reply = asked === -1 ? undefined : state.messages[asked + 1];
    return { answer: reply?.role === 'assistant' ? reply.content : '', pending: null };
}

export function createLessonChatStore(config: ILessonChatStoreConfig) {
    let state = INITIAL;
    let controller: AbortController | null = null;
    /** Counts changes to the conversation made here, so a slower load does not overwrite a newer one. */
    let revision = 0;
    let localId = 0;
    const listeners = new Set<() => void>();

    const update = (patch: Partial<ILessonChatState>) => {
        state = { ...state, ...patch };
        listeners.forEach((listener) => listener());
    };

    /** The exchange as the Local Service saves it: the question with its reply. */
    const keep = (question: string, answer: string, truncated = false) => {
        revision += 1;
        update({
            pending: null,
            messages: [
                ...state.messages,
                { id: `local-${++localId}`, role: 'user', content: question },
                { id: `local-${++localId}`, role: 'assistant', content: answer, ...(truncated && { truncated }) },
            ],
        });
    };

    async function run(question: string, position: number | null): Promise<void> {
        const mine = new AbortController();
        controller = mine;
        const current = () => controller === mine && !mine.signal.aborted;
        let answer = '';
        revision += 1;
        update({
            pending: { question, answer, status: 'streaming', error: null, position },
            sharedPosition: position,
            clearFailed: false,
        });

        const fail = (message: string, code: GenerateErrorCode) => {
            if (!current()) return;
            controller = null;
            mine.abort();
            update({
                pending: { question, answer, status: 'failed', error: { message, code }, position },
                providerReady: code === 'no_provider' ? false : state.providerReady,
            });
        };

        try {
            const response = await (config.fetch ?? globalThis.fetch)(config.streamUrl, {
                method: 'POST',
                headers: {
                    // eslint-disable-next-line @typescript-eslint/naming-convention
                    'Content-Type': 'application/json',
                    // eslint-disable-next-line @typescript-eslint/naming-convention
                    Accept: 'text/event-stream',
                    ...config.headers?.(),
                },
                body: JSON.stringify({ message: question, position: position ?? undefined }),
                signal: mine.signal,
            });
            if (!response.ok) return fail(await readHttpError(response), 'request_failed');
            if (!response.body) return fail('The response has no body', 'connection_lost');

            let finished = false;
            const parser = createSseParser((raw) => {
                if (finished || !current()) return;
                let packet: { status?: unknown; data?: unknown; message?: unknown; code?: unknown; truncated?: unknown };
                try {
                    packet = JSON.parse(raw);
                } catch {
                    return;
                }

                if (packet.status === 'error') {
                    finished = true;
                    const message = typeof packet.message === 'string' && packet.message ? packet.message : 'Failed';
                    fail(message, isServerCode(packet.code) ? packet.code : 'provider_error');
                } else if (packet.status === 'completed') {
                    finished = true;
                    controller = null;
                    keep(question, answer, packet.truncated === true);
                } else if (typeof packet.data === 'string' && packet.data) {
                    answer += packet.data;
                    update({ pending: { question, answer, status: 'streaming', error: null, position } });
                }
            });

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            while (!finished) {
                const { done, value } = await reader.read();
                if (done) break;
                parser.feed(decoder.decode(value, { stream: true }));
            }
            if (!finished) parser.flush();

            if (finished) await reader.cancel().catch(() => undefined);
            else fail('The connection closed before the reply finished', 'connection_lost');
        } catch (error) {
            if (!current()) return; // stopped, or the lesson was left
            fail(error instanceof Error ? error.message : 'Could not reach the Local Service', 'connection_lost');
        }
    }

    const isStreaming = () => state.pending?.status === 'streaming';

    return {
        /** Reads the saved conversation and whether a reply can be asked for now. Safe to call on every visit. */
        async load(): Promise<void> {
            const before = revision;
            try {
                const view = await config.getChat();
                update({
                    load: 'ready',
                    available: view.available,
                    sourceKind: view.sourceKind,
                    providerReady: view.providerReady,
                    ...(before === revision && !isStreaming()
                        ? {
                              messages: view.messages.map(({ messageId, role, content, truncated }) => ({
                                  id: String(messageId),
                                  role,
                                  content,
                                  ...(truncated && { truncated }),
                              })),
                          }
                        : {}),
                });
            } catch {
                if (state.load !== 'ready') update({ load: 'error' });
            }
        },

        /** Asks a question. Ignored while a reply is still coming. */
        send(question: string, position: number | null): Promise<void> {
            const text = question.trim();
            if (!text || isStreaming()) return Promise.resolve();
            return run(text, position);
        },

        /** Sends the failed question again, once, because the learner asked. */
        retry(): Promise<void> {
            const { pending } = state;
            return pending?.status === 'failed' ? run(pending.question, pending.position) : Promise.resolve();
        },

        /** Ends the reply and keeps what has arrived, as the Local Service does. */
        stop() {
            const { pending } = state;
            if (pending?.status !== 'streaming') return;
            controller?.abort();
            controller = null;
            if (pending.answer.trim()) keep(pending.question, pending.answer);
            else update({ pending: null });
        },

        async clear(): Promise<void> {
            if (isStreaming()) return;
            try {
                await config.clearChat();
                revision += 1;
                update({ messages: [], pending: null, sharedPosition: null, clearFailed: false });
            } catch {
                update({ clearFailed: true });
            }
        },

        /** The lesson was left: end a running request without telling anyone. */
        dispose() {
            controller?.abort();
            controller = null;
            if (isStreaming()) update({ pending: null });
        },

        getState: () => state,
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
    };
}

export type LessonChatStore = ReturnType<typeof createLessonChatStore>;
