import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.doUnmock('@microsoft/fetch-event-source');
});

/** Opens a desktop stream and returns it with the options the reader was given, so a test can play frames into it. */
const openDesktop = async () => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_DOZU_TARGET', 'desktop');
    vi.stubGlobal('dozu', { apiBase: 'http://127.0.0.1:5000', launchToken: 'tok' });
    const fetchEventSource = vi.fn().mockResolvedValue(undefined);
    vi.doMock('@microsoft/fetch-event-source', () => ({ fetchEventSource }));
    const { openEventSource } = await import('../event-source');
    const source = openEventSource('http://127.0.0.1:5000/api/event/generate/job/1');
    return { source, options: fetchEventSource.mock.calls[0][1] };
};

describe('openEventSource in the Desktop App', () => {
    // The API writes the result as an unnamed frame, then `event: complete` with only the job id. A native
    // EventSource gives the second one to a `complete` listener, never to onmessage, and the hooks rely on it.
    it('gives onmessage the unnamed frames only, like a native EventSource', async () => {
        const { source, options } = await openDesktop();
        const onmessage = vi.fn();
        source.onmessage = onmessage;

        options.onmessage({ event: '', data: '{"status":"completed","data":{"cards":1}}' });
        options.onmessage({ event: 'complete', data: '{"jobId":"1"}' });

        expect(onmessage).toHaveBeenCalledTimes(1);
        expect(onmessage.mock.calls[0][0].data).toBe('{"status":"completed","data":{"cards":1}}');
    });

    it('gives a named frame to the listeners of that name', async () => {
        const { source, options } = await openDesktop();
        const onComplete = vi.fn();
        const onError = vi.fn();
        source.addEventListener('complete', onComplete);
        source.addEventListener('error-frame', onError);

        options.onmessage({ event: 'complete', data: '{"jobId":"1"}' });

        expect(onComplete).toHaveBeenCalledTimes(1);
        expect(onComplete.mock.calls[0][0]).toMatchObject({ type: 'complete', data: '{"jobId":"1"}' });
        expect(onError).not.toHaveBeenCalled();
    });

    it('stops calling a listener that was removed', async () => {
        const { source, options } = await openDesktop();
        const onComplete = vi.fn();
        source.addEventListener('complete', onComplete);
        source.removeEventListener('complete', onComplete);

        options.onmessage({ event: 'complete', data: '{"jobId":"1"}' });

        expect(onComplete).not.toHaveBeenCalled();
    });

    it('treats `event: message` as an unnamed frame, as the EventSource standard does', async () => {
        const { source, options } = await openDesktop();
        const onmessage = vi.fn();
        const listener = vi.fn();
        source.onmessage = onmessage;
        source.addEventListener('message', listener);

        options.onmessage({ event: 'message', data: 'x' });

        expect(onmessage).toHaveBeenCalledTimes(1);
        expect(listener).toHaveBeenCalledTimes(1);
    });
});
