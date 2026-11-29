import { useEffect, useRef, useState } from 'react';
import { getDesktopApiUrl, isDesktopBuild } from '@/configs/desktopRuntime';

interface EventSourceOptions {
    onOpen?: () => void;
    onError?: (error: Event) => void;
    onMessage?: (event: MessageEvent) => void;
    withCredentials?: boolean;
    timeoutMs?: number;
    onTimeout?: () => void;
    startEvent?: () => void;
    endEvent?: () => void;
}
const BASE_URL = `${process.env.NEXT_PUBLIC_API_STREAM_SSE_URL}/api`;
const DEFAULT_TIMEOUT_MS = 5 * 60000; // 5 minutes
export type EventSourceStatus = 'idle' | 'connecting' | 'open' | 'closed' | 'timeout' | 'error' | 'completed';

export function useEventSource<T>(url: string | null, options: EventSourceOptions = {}) {
    const eventSourceRef = useRef<EventSource | null>(null);
    const [data, setData] = useState<T | null>(null);
    const [status, setStatus] = useState<EventSourceStatus>('idle');

    useEffect(() => {
        if (!url) {
            setStatus('idle');
            return;
        }

        setStatus('connecting');

        let disposed = false;
        let disconnect: (() => void) | undefined;

        const connect = (endpoint: string) => {
            const eventSource = new EventSource(endpoint, {
                withCredentials: isDesktopBuild || options?.withCredentials || false,
            });

            const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
            let completionTimer: ReturnType<typeof setTimeout> | undefined;
            const timeoutId = setTimeout(() => {
                setStatus('timeout');
                eventSource.close();
                options.onTimeout?.();
            }, timeoutMs);

            eventSource.onopen = () => {
                setStatus('open');
                options.onOpen?.();
            };

            eventSource.onerror = (error) => {
                console.error('EventSource error:', error);
                setStatus('closed');
                eventSource.close();
                clearTimeout(timeoutId);
            };

            eventSource.onmessage = (event) => {
                try {
                    const parsedData = JSON.parse(event.data);
                    if (parsedData) setData(parsedData);

                    if (parsedData?.status === 'completed') {
                        setStatus('completed');
                        clearTimeout(timeoutId);
                        clearTimeout(completionTimer);
                        completionTimer = setTimeout(() => eventSource.close(), 1000);
                    } else if (parsedData?.status === 'error') {
                        setStatus('error');
                        clearTimeout(timeoutId);
                        eventSource.close();
                    }

                    options.onMessage?.(event);
                } catch (error) {
                    console.error('Failed to parse SSE data:', error);
                }
            };

            eventSourceRef.current = eventSource;
            disconnect = () => {
                eventSource.close();
                clearTimeout(timeoutId);
                clearTimeout(completionTimer);
                eventSourceRef.current = null;
            };
        };

        if (isDesktopBuild) {
            void getDesktopApiUrl(url).then((endpoint) => {
                if (!disposed) connect(endpoint);
            }).catch((error: unknown) => {
                if (disposed) return;
                console.error('Desktop event stream setup failed:', error);
                setStatus('error');
            });
        } else {
            connect(`${BASE_URL}${url}`);
        }

        return () => {
            disposed = true;
            disconnect?.();
            setStatus('closed');
        };
    }, [url, options?.withCredentials, options?.timeoutMs]);

    return { data, status, eventSourceRef };
}
