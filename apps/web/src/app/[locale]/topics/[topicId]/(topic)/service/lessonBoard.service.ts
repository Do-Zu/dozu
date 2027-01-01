import { AxiosError } from 'axios';
import { deleteRequest, getRequest, patchRequest, postRequest } from '@/api/api';
import { isStepQuestion } from '@/components/whiteboard-player/questions';
import { createSseParser, SERVER_ERROR_CODES } from '@/hooks/generate/generateStream';
import { launchTokenHeaders } from '@/lib/desktop-target';
import { readProviderRequestError } from '@/utils/ai/providerErrors';
import {
    LessonBoardRequestError,
    type AnswerResult,
    type AnswerReveal,
    type AskBody,
    type AskEvent,
    type BoardMessage,
    type ExplainBody,
    type ExplainEvent,
    type ObjectionBody,
    type ObjectionResult,
    type BoardOverview,
    type MakeBoardBody,
    type MakeOutcome,
    type SaveBoardBody,
} from '../types/lessonBoard.type';

/** The calls of one lesson's board. A failed call throws a `LessonBoardRequestError` that carries the Local Service's code. */
async function call<T>(work: () => Promise<{ status: string; message: string; data: T }>): Promise<T> {
    try {
        const response = await work();
        if (response.status !== 'success') throw new LessonBoardRequestError(response.message);
        return response.data;
    } catch (error) {
        if (error instanceof LessonBoardRequestError) throw error;
        if (error instanceof AxiosError && error.code === 'ERR_CANCELED') throw error;
        const read = readProviderRequestError(error, error instanceof Error ? error.message : 'The request failed');
        throw new LessonBoardRequestError(read.message, read.status, read.errorCode);
    }
}

const isServerCode = (code: unknown): code is string =>
    typeof code === 'string' && (SERVER_ERROR_CODES as readonly string[]).includes(code);

async function httpError(response: Response): Promise<LessonBoardRequestError> {
    let message = `Request failed (${response.status})`;
    let code: string | undefined;
    try {
        const body = (await response.json()) as { message?: unknown; errorCode?: unknown };
        if (typeof body?.message === 'string' && body.message) message = body.message;
        if (typeof body?.errorCode === 'string') code = body.errorCode;
    } catch {
        // not JSON: the status is the message
    }
    return new LessonBoardRequestError(message, response.status, code);
}

export interface AskStreamConfig {
    url: string;
    fetch?: typeof fetch;
    headers?: () => Record<string, string>;
}

/**
 * An answer to a question, as it streams. The Local Service reads the marks (a mark cut by the end of a chunk is held
 * until it is whole), so the text here carries whole places and `[general]` only. Closing `signal` ends the request,
 * and the Local Service stops the provider. A failure throws a `LessonBoardRequestError`.
 */
export async function* askStream(body: AskBody, signal: AbortSignal, config: AskStreamConfig): AsyncGenerator<AskEvent, void, unknown> {
    const response = await (config.fetch ?? globalThis.fetch)(config.url, {
        method: 'POST',
        headers: {
            // eslint-disable-next-line @typescript-eslint/naming-convention
            'Content-Type': 'application/json',
            // eslint-disable-next-line @typescript-eslint/naming-convention
            Accept: 'text/event-stream',
            ...config.headers?.(),
        },
        body: JSON.stringify(body),
        signal,
    });
    if (!response.ok) throw await httpError(response);
    if (!response.body) throw new LessonBoardRequestError('The response has no body');

    const queue: AskEvent[] = [];
    let failure: LessonBoardRequestError | null = null;
    let finished = false;
    const parser = createSseParser((raw) => {
        if (finished) return;
        let packet: { status?: unknown; data?: unknown; event?: unknown; partId?: unknown; message?: unknown; code?: unknown };
        try {
            packet = JSON.parse(raw);
        } catch {
            return;
        }
        if (packet.status === 'error') {
            finished = true;
            const message = typeof packet.message === 'string' && packet.message ? packet.message : 'Failed';
            failure = new LessonBoardRequestError(message, undefined, isServerCode(packet.code) ? packet.code : 'provider_error');
        } else if (packet.status === 'completed') {
            finished = true;
            const message = typeof packet.message === 'object' && packet.message !== null ? (packet.message as BoardMessage) : undefined;
            queue.push({ type: 'done', message });
        } else if (packet.event === 'light' && typeof packet.partId === 'string') {
            queue.push({ type: 'light', partId: packet.partId });
        } else if (packet.event === 'offer') {
            queue.push({ type: 'offer' });
        } else if (typeof packet.data === 'string' && packet.data) {
            queue.push({ type: 'text', text: packet.data });
        }
    });

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    try {
        while (!finished) {
            const { done, value } = await reader.read();
            if (done) break;
            parser.feed(decoder.decode(value, { stream: true }));
            while (queue.length > 0) yield queue.shift()!;
        }
        if (!finished) parser.flush();
        while (queue.length > 0) yield queue.shift()!;
        if (failure) throw failure;
        if (!finished) throw new LessonBoardRequestError('The connection closed before the answer finished');
    } finally {
        await reader.cancel().catch(() => undefined);
    }
}

const isStep = (value: unknown): value is Extract<ExplainEvent, { type: 'step' }>['step'] => {
    const step = value as { name?: unknown; sentences?: unknown } | null;
    return (
        typeof step?.name === 'string' &&
        Array.isArray(step.sentences) &&
        step.sentences.every((s) => typeof s?.say === 'string' && typeof s?.source === 'string' && typeof s?.at === 'string' && Array.isArray(s?.moves))
    );
};

/**
 * An explanation of a passage, as it streams: the plan (the title and the names of the steps), then each step as soon as it
 * has passed its checks, then the end. Closing `signal` ends the request, and the Local Service stops the provider. Steps that
 * came are delivered before a failure. A request that fails at once throws a `LessonBoardRequestError` with the status and code
 * of the Local Service, as a board does.
 *
 * The end (`done`) is delivered at once, and the connection is kept open after it: the question of each step may come later on the
 * same connection, one `question` event each. From the end on nothing is an error: a packet that is wrong, a failure of the
 * connection or an early close only ends the stream, because the explanation is whole and must not change.
 */
export async function* explainStream(body: ExplainBody, signal: AbortSignal, config: AskStreamConfig): AsyncGenerator<ExplainEvent, void, unknown> {
    const response = await (config.fetch ?? globalThis.fetch)(config.url, {
        method: 'POST',
        headers: {
            // eslint-disable-next-line @typescript-eslint/naming-convention
            'Content-Type': 'application/json',
            // eslint-disable-next-line @typescript-eslint/naming-convention
            Accept: 'text/event-stream',
            ...config.headers?.(),
        },
        body: JSON.stringify(body),
        signal,
    });
    if (!response.ok) throw await httpError(response);
    if (!response.body) throw new LessonBoardRequestError('The response has no body');

    const queue: ExplainEvent[] = [];
    let failure: LessonBoardRequestError | null = null;
    /** An error came before the end: nothing more is read. */
    let finished = false;
    /** The end came: what follows is only questions, and nothing that goes wrong is an error. */
    let completed = false;
    const parser = createSseParser((raw) => {
        if (finished) return;
        let packet: { status?: unknown; event?: unknown; title?: unknown; steps?: unknown; index?: unknown; step?: unknown; outcome?: unknown; message?: unknown; code?: unknown; question?: unknown };
        try {
            packet = JSON.parse(raw);
        } catch {
            return;
        }
        if (completed) {
            if (packet.event === 'question' && typeof packet.index === 'number' && Number.isInteger(packet.index) && packet.index >= 0 && isStepQuestion(packet.question)) {
                const { ask, answer, why, help } = packet.question;
                queue.push({ type: 'question', index: packet.index, question: { ask, answer, why, help: { step: help.step, sentence: help.sentence } } });
            }
            return;
        }
        if (packet.status === 'error') {
            finished = true;
            const message = typeof packet.message === 'string' && packet.message ? packet.message : 'Failed';
            failure = new LessonBoardRequestError(message, undefined, isServerCode(packet.code) ? packet.code : 'provider_error');
        } else if (packet.status === 'completed') {
            completed = true;
            queue.push({ type: 'done', outcome: packet.outcome === 'words' ? 'words' : 'complete', steps: typeof packet.steps === 'number' ? packet.steps : 0 });
        } else if (packet.event === 'plan' && typeof packet.title === 'string' && Array.isArray(packet.steps) && packet.steps.every((s) => typeof s === 'string')) {
            queue.push({ type: 'plan', title: packet.title, steps: packet.steps as string[] });
        } else if (packet.event === 'step' && typeof packet.index === 'number' && isStep(packet.step)) {
            queue.push({ type: 'step', index: packet.index, step: packet.step });
        }
    });

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    try {
        while (!finished) {
            let chunk: ReadableStreamReadResult<Uint8Array>;
            try {
                chunk = await reader.read();
            } catch (error) {
                if (completed) return; // the explanation is whole: a connection that fails now only ends the questions
                throw error;
            }
            if (chunk.done) break;
            parser.feed(decoder.decode(chunk.value, { stream: true }));
            while (queue.length > 0) yield queue.shift()!;
        }
        if (!finished) parser.flush();
        while (queue.length > 0) yield queue.shift()!;
        if (failure) throw failure;
        if (!finished && !completed) throw new LessonBoardRequestError('The connection closed before the explanation finished');
    } finally {
        await reader.cancel().catch(() => undefined);
    }
}

const base = (topicId: number) => `/topics/${topicId}/board`;

export const lessonBoardService = {
    overview: (topicId: number) => call(() => getRequest<null, BoardOverview>(base(topicId))),

    make: (topicId: number, body: MakeBoardBody, signal: AbortSignal) =>
        call(() => postRequest<MakeBoardBody, MakeOutcome>(base(topicId), body, { signal })),

    save: (topicId: number, body: SaveBoardBody) =>
        call(() => patchRequest<SaveBoardBody, { updatedAt: string }>(base(topicId), body)),

    checkAnswer: (topicId: number, answer: string, signal: AbortSignal) =>
        call(() => postRequest<{ answer: string }, AnswerResult>(`${base(topicId)}/answers`, { answer }, { signal })),

    reveal: (topicId: number) =>
        call(() => postRequest<null, { answer: AnswerReveal }>(`${base(topicId)}/reveal`, null)),

    /** The answer is streamed with `fetch`. The Desktop build replaces the `process.env` expression with its address. */
    ask: (topicId: number, body: AskBody, signal: AbortSignal) =>
        askStream(body, signal, {
            url: `${process.env.NEXT_PUBLIC_API_STREAM_SSE_URL}/api/topics/${topicId}/board/questions/stream`,
            headers: launchTokenHeaders,
        }),

    /** The explanation of a passage is streamed with `fetch`, like an answer. Nothing is stored. */
    explain: (topicId: number, body: ExplainBody, signal: AbortSignal) =>
        explainStream(body, signal, {
            url: `${process.env.NEXT_PUBLIC_API_STREAM_SSE_URL}/api/topics/${topicId}/board/explanations/stream`,
            headers: launchTokenHeaders,
        }),

    object: (topicId: number, body: ObjectionBody, signal: AbortSignal) =>
        call(() => postRequest<ObjectionBody, ObjectionResult>(`${base(topicId)}/objections`, body, { signal })),

    remove: async (topicId: number) => {
        try {
            await deleteRequest(base(topicId));
        } catch (error) {
            const read = readProviderRequestError(error, 'The board could not be removed');
            throw new LessonBoardRequestError(read.message, read.status, read.errorCode);
        }
    },
};

export type LessonBoardApi = typeof lessonBoardService;
