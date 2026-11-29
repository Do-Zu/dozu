import { useCallback, useEffect, useRef, useState } from 'react';
import { EventStreamContentType, fetchEventSource } from '@microsoft/fetch-event-source';
import { useAuthStorage } from '@/app/[locale]/auth/hooks/useAuthStorage';
import { getDesktopApiUrl, isDesktopBuild } from '@/configs/desktopRuntime';
interface EventSourceOptions<TRes> {
    method: string;
    onOpen?: () => void;
    onError?: (error: Event) => void;
    onMessage?: (data: TRes) => void;
    withCredentials?: boolean;
    timeoutMs?: number;
    onTimeout?: () => void;
    startEvent?: () => void;
    endEvent?: () => void;
}
const BASE_URL = `${process.env.NEXT_PUBLIC_API_STREAM_SSE_URL}/api`;
// const DEFAULT_TIMEOUT_MS = 2 * 60000; // 5 minutes
export type EventSourceStatus = 'idle' | 'connecting' | 'open' | 'closed' | 'timeout' | 'error' | 'completed';

// eslint-disable-next-line @typescript-eslint/no-unused-vars
class RetirableError extends Error {}
class FatalError extends Error {}

export function useEventSourceStream<TReq, TRes>(
    url: string | null,
    options: EventSourceOptions<TRes> = { method: 'POST' },
) {
    const { user } = useAuthStorage();

    const timeoutIdRef = useRef<NodeJS.Timeout | null>(null);
    const [data, setData] = useState<TRes | null>(null);
    const [status, setStatus] = useState<EventSourceStatus>('idle');

    // const timeoutMs = useMemo(() => {
    //     return options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    // }, [options?.timeoutMs]);

    const abortControllerRef = useRef<AbortController | null>(null);

    const handleEventMessage = useCallback(
        (data: string) => {
            try {
                const parsedData = JSON.parse(data);

                if (parsedData) {
                    setData(parsedData);
                }

                if (parsedData?.status === 'completed') {
                    setStatus('completed');
                    abortControllerRef.current?.abort();
                } else if (parsedData?.status === 'error') {
                    setStatus('error');
                    abortControllerRef.current?.abort();
                }

                if (options.onMessage) options.onMessage(parsedData);
            } catch (error) {
                console.error('Failed to parse SSE data:', error);
            }
        },
        [abortControllerRef, options],
    );

    const execute = useCallback(
        async (payload: TReq) => {
            // Cleanup previous connection if exists
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }

            const controller = new AbortController();
            abortControllerRef.current = controller;

            if (timeoutIdRef.current) {
                clearTimeout(timeoutIdRef.current);
            }

            if (!url) {
                setStatus('idle');
                return;
            }

            setStatus('connecting');

            let endpoint = `${BASE_URL}${url}`;
            if (isDesktopBuild) {
                try {
                    endpoint = await getDesktopApiUrl(url);
                } catch (error) {
                    if (!controller.signal.aborted) {
                        console.error('Desktop stream URL resolution failed:', error);
                        setStatus('error');
                    }
                    return;
                }
                if (controller.signal.aborted) return;
            }

            fetchEventSource(endpoint, {
                method: options.method,
                body: JSON.stringify(payload),
                headers: {
                    // eslint-disable-next-line @typescript-eslint/naming-convention
                    'Content-Type': 'application/json',
                    // eslint-disable-next-line @typescript-eslint/naming-convention
                    ...(isDesktopBuild ? {} : { Authorization: `Bearer ${user?.accessToken}` }),
                },

                signal: controller.signal,
                ...(isDesktopBuild ? { redirect: 'error' as const, credentials: 'include' as const } : {}),

                async onopen(response) {
                    if (response.ok && response.headers.get('content-type') === EventStreamContentType) {
                        return; // everything's good
                    } else if (response.status >= 400 && response.status < 500) {
                        // client-side errors are usually non-retriable:
                        throw new FatalError();
                    } else {
                        return;
                    }
                },
                onmessage(msg) {
                    // if the server emits an error message, throw an exception
                    // so it gets handled by the onerror callback below:

                    handleEventMessage(msg.data);

                    if (msg.event === 'FatalError') {
                        throw new FatalError(msg.data);
                    }
                },
                onclose() {
                    setStatus((prev) => (prev === 'connecting' ? 'closed' : prev));
                },
                onerror(err) {
                    if (err instanceof FatalError) {
                        throw err; // rethrow to stop the operation
                    } else {
                        // do nothing to automatically retry. You can also
                        // return a specific retry interval here.
                    }
                },
            });
        },
        [url, options, user?.accessToken, handleEventMessage],
    );

    useEffect(() => {
        return () => {
            setStatus('closed');
            abortControllerRef.current?.abort();
        };
    }, []);

    return { execute, data, status };
}
