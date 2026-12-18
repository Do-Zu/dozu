import { useEffect, useRef, useSyncExternalStore } from 'react';
import { IS_DESKTOP_TARGET, launchTokenHeaders } from '@/lib/desktop-target';
import { URL_GENERATE_STREAM } from '@/utils/constants/generate';
import {
    createGenerateStream,
    GenerateStream,
    GenerateStreamCallbacks,
    GenerateStreamError,
    GenerateStreamRequest,
} from './generateStream';
import { useGenerateErrorNotice } from './useGenerateErrorNotice';

export type { GenerateStreamError, GenerateStreamRequest, GenerateStreamStatus } from './generateStream';

export interface UseGenerateStreamOptions<TRes> extends GenerateStreamCallbacks<TRes> {
    /** Show a toast that explains a failure (the default). Pass false when the screen explains it itself. */
    notifyOnError?: boolean;
}

/** The Local Service's address. The Desktop build replaces the `process.env` expression with the launch address. */
const STREAM_URL = `${process.env.NEXT_PUBLIC_API_STREAM_SSE_URL}/api${URL_GENERATE_STREAM}`;

/**
 * Generates content over `POST /generate/v4/stream` and streams it into the screen. One hook for every generate screen.
 *
 *     const { execute, stop, retry, isGenerating, text, items, data, error } = useGenerateStream<Flashcard[]>({
 *         onSuccess: (cards) => ...,
 *     });
 *     await execute({ content, type: 'flashcard', options });
 *
 * - `execute(request)` sends ONE request and resolves when that generation has ended, however it ended. A running
 *   generation is replaced. `request` is `{ content, type, options }`: `type` is `flashcard`, `quiz`, `mindmap`,
 *   `short_summary` or `multi_node_flashcard`; `options` goes to the server as it is (`commonGenerateOptions`,
 *   `nodesData`, `mindmapGenerateOptions`, `model`).
 * - There is NEVER an automatic retry: the Provider bills each call. After a failure `retry()` sends the last request
 *   again, once, when the Learner asks. `stop()` ends a running generation and keeps what has arrived.
 * - `status`: idle | connecting | streaming | completed | stopped | error. `isGenerating` is connecting or streaming.
 * - `text` is every piece received so far (kept after a stop or a failure); `items` are the complete items of an
 *   array reply so far; `data` is the whole reply parsed, only once completed: an array or object for JSON types,
 *   the HTML text for `short_summary`. Code fences around JSON are removed.
 * - `error` is `{ message, code }` after a failure: `no_provider`, `signin_required`, `usage_limit`,
 *   `context_too_long`, `invalid_output`, `provider_error` (from the server) or `request_failed`, `connection_lost`
 *   (from the client). Branch on `code`. A toast explains the failure unless `notifyOnError` is false.
 * - Callbacks: `onSuccess(data)`, `onError(error)` (not on a stop), `onChunk(delta, text)`, `onStop()`, and
 *   `validateGeneratedData(data)` to check or convert the reply (a refusal becomes an `invalid_output` error).
 * - The request ends when the screen unmounts, and the browser warns before the page is closed or reloaded while
 *   generating. A generation lost by leaving the page is not resumed.
 */
export default function useGenerateStream<TRes = unknown, TItem = TRes extends (infer U)[] ? U : unknown>(
    options?: UseGenerateStreamOptions<TRes>,
) {
    const notify = useGenerateErrorNotice();

    // Callbacks are read when they are needed, so a re-render never restarts or loses a generation.
    const latest = useRef({ options, notify });
    useEffect(() => {
        latest.current = { options, notify };
    });

    const streamRef = useRef<GenerateStream<TRes, TItem> | null>(null);
    if (!streamRef.current) {
        streamRef.current = createGenerateStream<TRes, TItem>({
            url: STREAM_URL,
            headers: launchTokenHeaders,
            callbacks: () => {
                const { options: current, notify: notifyError } = latest.current;
                return {
                    ...current,
                    onError(error: GenerateStreamError) {
                        if (current?.notifyOnError !== false) notifyError(error);
                        current?.onError?.(error);
                    },
                };
            },
        });
    }
    const stream = streamRef.current;

    const state = useSyncExternalStore(stream.subscribe, stream.getState, stream.getState);
    const isGenerating = state.status === 'connecting' || state.status === 'streaming';

    useEffect(() => () => stream.dispose(), [stream]);

    // Closing or reloading the page loses the generation: ask first. Not in the Desktop App: Electron closes the
    // window only if the page does not cancel `beforeunload`, and the app has no dialog for it.
    useEffect(() => {
        if (!isGenerating || IS_DESKTOP_TARGET) return;
        const warn = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [isGenerating]);

    return {
        execute: (request: GenerateStreamRequest) => stream.execute(request),
        stop: stream.stop,
        retry: stream.retry,
        /** Back to idle: forgets the reply and the error. */
        reset: stream.reset,
        status: state.status,
        isGenerating,
        text: state.text,
        data: state.data,
        items: state.items,
        error: state.error,
    };
}
