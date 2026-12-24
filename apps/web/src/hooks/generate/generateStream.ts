import { extractCompleteItems, stripCodeFences } from './normalizeStreamByStructure';
import type { IGenerateOptions, ValidateGeneratedDataFn } from './type';

/**
 * The client of `POST /generate/v4/stream`, with no React in it (the hook is `useGenerateStream`).
 *
 * The Local Service answers with server-sent events: `{status:'connected'}`, then one
 * `{status:'connected', data:<text>}` per piece of the reply, then `{status:'completed'}`, or
 * `{status:'error', message, code}` instead. This reads that stream with `fetch` directly and never reconnects: a
 * generation is billed by the Provider, so a failed or interrupted one must not run again unless the Learner asks
 * (`retry`). The reply of one request is therefore always the reply of one Provider call.
 */

/** Codes the Local Service puts on an error packet, and the two this client adds for failures before or around it. */
export const SERVER_ERROR_CODES = [
    'no_provider',
    'signin_required',
    'usage_limit',
    'context_too_long',
    'invalid_output',
    'provider_error',
] as const;
export type GenerateErrorCode = (typeof SERVER_ERROR_CODES)[number] | 'request_failed' | 'connection_lost';

export interface GenerateStreamError {
    message: string;
    code: GenerateErrorCode;
}

export type GenerateStreamStatus = 'idle' | 'connecting' | 'streaming' | 'completed' | 'stopped' | 'error';

export interface GenerateStreamRequest {
    content: string;
    /** `flashcard`, `quiz`, `mindmap`, `short_summary` or `multi_node_flashcard`. */
    type: string;
    options?: IGenerateOptions;
}

export interface GenerateStreamState<TRes, TItem> {
    status: GenerateStreamStatus;
    /** Every piece of the reply received so far, joined. Kept after a stop or a failure. */
    text: string;
    /** The whole reply, parsed, once completed (and valid). `null` before and after a stop or a failure. */
    data: TRes | null;
    /** The complete items of an array reply so far (a flashcard, a question...). Kept after a stop or a failure. */
    items: TItem[];
    error: GenerateStreamError | null;
}

export interface GenerateStreamCallbacks<TRes> {
    onSuccess?: (data: TRes) => void;
    /** A failure that ended the stream. Not called when the Learner stopped it. */
    onError?: (error: GenerateStreamError) => void;
    /** Each piece of the reply, and the reply so far. */
    onChunk?: (delta: string, text: string) => void;
    onStop?: () => void;
    /** Checks (and may convert) the parsed reply; `ok: false` ends the stream as an `invalid_output` error. */
    validateGeneratedData?: ValidateGeneratedDataFn<TRes>;
}

export interface GenerateStreamConfig<TRes> {
    /** Absolute or relative URL of the stream. */
    url: string;
    fetch?: typeof fetch;
    headers?: () => Record<string, string>;
    /** Read at the moment it is needed, so the latest callbacks always win. */
    callbacks?: () => GenerateStreamCallbacks<TRes>;
}

/** The replies that are text, not JSON. */
const TEXT_REPLY_TYPES = new Set(['short_summary']);

export const isTextReplyType = (type: string): boolean => TEXT_REPLY_TYPES.has(type);

/** The request body the Local Service reads: only `content`, `type` and `options`, all of `options` as it is. */
export const buildStreamBody = ({ content, type, options }: GenerateStreamRequest) => ({ content, type, options });

const isServerCode = (code: unknown): code is (typeof SERVER_ERROR_CODES)[number] =>
    typeof code === 'string' && (SERVER_ERROR_CODES as readonly string[]).includes(code);

const isEmptyReply = (value: unknown): boolean =>
    value === null ||
    value === undefined ||
    value === '' ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === 'object' && !Array.isArray(value) && Object.keys(value as object).length === 0);

/** Reads server-sent events: calls `onData` with the data of every complete event. Handles any chunk boundary. */
export function createSseParser(onData: (data: string) => void) {
    let buffer = '';

    const dispatch = (event: string) => {
        const data: string[] = [];
        for (const line of event.split('\n')) {
            if (!line.startsWith('data:')) continue; // comments (":") and other fields carry nothing we use
            data.push(line.slice(5).replace(/^ /, ''));
        }
        if (data.length > 0) onData(data.join('\n'));
    };

    return {
        feed(chunk: string) {
            buffer = (buffer + chunk).replace(/\r\n/g, '\n');
            let end = buffer.indexOf('\n\n');
            while (end !== -1) {
                dispatch(buffer.slice(0, end));
                buffer = buffer.slice(end + 2);
                end = buffer.indexOf('\n\n');
            }
        },
        /** The stream ended: an event without its closing blank line still counts. */
        flush() {
            if (buffer.trim()) dispatch(buffer);
            buffer = '';
        },
    };
}

const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

export const readHttpError = async (response: Response): Promise<string> => {
    try {
        const body = (await response.json()) as { message?: unknown };
        if (typeof body?.message === 'string' && body.message) return body.message;
    } catch {
        // not JSON: fall through
    }
    return `Request failed (${response.status})`;
};

export function createGenerateStream<TRes = unknown, TItem = unknown>(config: GenerateStreamConfig<TRes>) {
    const initial: GenerateStreamState<TRes, TItem> = { status: 'idle', text: '', data: null, items: [], error: null };
    let state = initial;
    let controller: AbortController | null = null;
    let lastRequest: GenerateStreamRequest | null = null;
    const listeners = new Set<() => void>();

    const callbacks = () => config.callbacks?.() ?? {};
    const update = (patch: Partial<GenerateStreamState<TRes, TItem>>) => {
        state = { ...state, ...patch };
        listeners.forEach((listener) => listener());
    };
    const isRunning = () => state.status === 'connecting' || state.status === 'streaming';

    /** Ends the current request without a word (a new one replaces it, or the screen is gone). */
    const abortSilently = () => {
        controller?.abort();
        controller = null;
    };

    async function run(request: GenerateStreamRequest): Promise<void> {
        abortSilently();
        const mine = new AbortController();
        controller = mine;
        const current = () => controller === mine && !mine.signal.aborted;

        let text = '';
        update({ status: 'connecting', text: '', data: null, items: [], error: null });

        const fail = (error: GenerateStreamError) => {
            if (!current()) return;
            controller = null;
            mine.abort();
            update({ status: 'error', error });
            callbacks().onError?.(error);
        };

        try {
            const response = await (config.fetch ?? globalThis.fetch)(config.url, {
                method: 'POST',
                headers: {
                    // eslint-disable-next-line @typescript-eslint/naming-convention
                    'Content-Type': 'application/json',
                    // eslint-disable-next-line @typescript-eslint/naming-convention
                    Accept: 'text/event-stream',
                    ...config.headers?.(),
                },
                body: JSON.stringify(buildStreamBody(request)),
                signal: mine.signal,
            });

            if (!response.ok) return fail({ message: await readHttpError(response), code: 'request_failed' });
            if (!response.body) return fail({ message: 'The response has no body', code: 'connection_lost' });

            let finished = false;
            const onPacket = (raw: string) => {
                if (finished || !current()) return;
                let packet: { status?: unknown; data?: unknown; message?: unknown; code?: unknown };
                try {
                    packet = JSON.parse(raw);
                } catch {
                    return;
                }

                if (packet.status === 'error') {
                    finished = true;
                    const message = typeof packet.message === 'string' && packet.message ? packet.message : 'Failed';
                    fail({ message, code: isServerCode(packet.code) ? packet.code : 'provider_error' });
                } else if (packet.status === 'completed') {
                    finished = true;
                    complete(request, text, fail, () => current());
                } else if (typeof packet.data === 'string' && packet.data) {
                    text += packet.data;
                    update({ status: 'streaming', text, items: extractCompleteItems(text) as TItem[] });
                    callbacks().onChunk?.(packet.data, text);
                } else if (state.status === 'connecting') {
                    update({ status: 'streaming' });
                }
            };

            const parser = createSseParser(onPacket);
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            while (!finished) {
                const { done, value } = await reader.read();
                if (done) break;
                parser.feed(decoder.decode(value, { stream: true }));
            }
            if (!finished) parser.flush();

            if (finished) {
                await reader.cancel().catch(() => undefined);
            } else {
                fail({ message: 'The connection closed before the generation finished', code: 'connection_lost' });
            }
        } catch (error) {
            if (!current()) return; // stopped, replaced or unmounted
            fail({ message: messageOf(error, 'Could not reach the Local Service'), code: 'connection_lost' });
        }
    }

    /** The stream said `completed`: parse the reply as its type says and hand it over. */
    function complete(
        request: GenerateStreamRequest,
        text: string,
        fail: (error: GenerateStreamError) => void,
        current: () => boolean,
    ) {
        let parsed: unknown;
        if (isTextReplyType(request.type)) {
            parsed = text;
        } else {
            try {
                parsed = JSON.parse(stripCodeFences(text));
            } catch {
                parsed = null;
            }
        }

        if (isEmptyReply(parsed)) {
            return fail({ message: 'The reply could not be read', code: 'invalid_output' });
        }

        let data = parsed as TRes;
        const validate = callbacks().validateGeneratedData;
        if (validate) {
            const result = validate(data);
            if (!result.ok) {
                return fail({ message: messageOf(result.error, 'The reply is not in the expected shape'), code: 'invalid_output' });
            }
            data = result.data;
        }

        if (!current()) return;
        controller = null;
        update({ status: 'completed', data });
        callbacks().onSuccess?.(data);
    }

    return {
        /** Starts a generation (replacing a running one). Resolves when this one has ended, however it ended. */
        execute(request: GenerateStreamRequest): Promise<void> {
            lastRequest = request;
            return run(request);
        },
        /** Starts the last request again: one new request, never before the Learner asks. */
        retry(): Promise<void> {
            return lastRequest ? run(lastRequest) : Promise.resolve();
        },
        /** Ends a running generation and keeps what has arrived (`text`, `items`). */
        stop() {
            if (!isRunning()) return;
            abortSilently();
            update({ status: 'stopped' });
            callbacks().onStop?.();
        },
        /** Back to idle, forgetting the reply (the last request is forgotten too). */
        reset() {
            abortSilently();
            lastRequest = null;
            state = initial;
            listeners.forEach((listener) => listener());
        },
        /** The screen is gone: end the request without telling anyone. */
        dispose: abortSilently,
        isRunning,
        getState: () => state,
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}

export type GenerateStream<TRes = unknown, TItem = unknown> = ReturnType<typeof createGenerateStream<TRes, TItem>>;
