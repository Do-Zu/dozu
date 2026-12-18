import { fetchEventSource } from '@microsoft/fetch-event-source';
import { IS_DESKTOP_TARGET, launchTokenHeaders } from '@/lib/desktop-target';

/** The part of EventSource that the hooks use. */
export interface EventSourceLike {
    onopen: ((event: Event) => void) | null;
    onerror: ((event: Event) => void) | null;
    onmessage: ((event: MessageEvent) => void) | null;
    /** Listens to frames that carry an `event:` name (`complete`, ...). Unnamed frames go to `onmessage`. */
    addEventListener(type: string, listener: (event: MessageEvent) => void): void;
    removeEventListener(type: string, listener: (event: MessageEvent) => void): void;
    close(): void;
}

/**
 * Opens a server-sent events stream. The Website uses the browser's EventSource. The Desktop App cannot: a native
 * EventSource cannot send the launch token header the Local Service requires, and the token must not travel in the
 * URL (it would end up in logs). So there the stream is a fetch with the header, exposing the same surface.
 */
export function openEventSource(url: string, options: { withCredentials?: boolean } = {}): EventSourceLike {
    if (!IS_DESKTOP_TARGET) return new EventSource(url, { withCredentials: options.withCredentials || false });

    const controller = new AbortController();
    const listeners = new Map<string, Set<(event: MessageEvent) => void>>();
    const source: EventSourceLike = {
        onopen: null,
        onerror: null,
        onmessage: null,
        addEventListener(type, listener) {
            const set = listeners.get(type) ?? new Set();
            set.add(listener);
            listeners.set(type, set);
        },
        removeEventListener: (type, listener) => void listeners.get(type)?.delete(listener),
        close: () => controller.abort(),
    };
    fetchEventSource(url, {
        headers: launchTokenHeaders(),
        signal: controller.signal,
        openWhenHidden: true,
        async onopen(response) {
            if (!response.ok) throw new Error(`SSE ${response.status}`);
            source.onopen?.(new Event('open'));
        },
        onmessage(message) {
            // As in a native EventSource: a frame with an `event:` name goes to the listeners of that name and never to
            // onmessage (the API ends every job with `event: complete` and only the job id, which must not replace the result).
            const type = message.event || 'message';
            const event = new MessageEvent(type, { data: message.data });
            if (type === 'message') source.onmessage?.(event);
            listeners.get(type)?.forEach((listener) => listener(event));
        },
        onerror(error) {
            source.onerror?.(new Event('error'));
            throw error; // no automatic retry: the hooks close the stream on error, as with EventSource.close()
        },
    }).catch(() => undefined);
    return source;
}
