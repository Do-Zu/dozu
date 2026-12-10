import { afterEach, describe, expect, it, vi } from 'vitest';

const load = async (target: 'desktop' | 'website', bridge?: { apiBase?: string; launchToken?: string }) => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_DOZU_TARGET', target);
    if (bridge) vi.stubGlobal('dozu', bridge);
    return import('../desktop-target');
};

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
});

describe('launch token headers', () => {
    it('carry the token the preload handed over in the Desktop App', async () => {
        const { launchTokenHeaders } = await load('desktop', { apiBase: 'http://127.0.0.1:5000', launchToken: 'tok' });
        expect(launchTokenHeaders()).toEqual({ 'x-dozu-launch-token': 'tok' });
    });

    it('are empty without a bridge or token, and always in the Website build', async () => {
        expect((await load('desktop')).launchTokenHeaders()).toEqual({});
        expect((await load('desktop', { launchToken: '' })).launchTokenHeaders()).toEqual({});
        expect((await load('website', { launchToken: 'tok' })).launchTokenHeaders()).toEqual({});
    });
});

describe('server-sent events', () => {
    it('open with the token header in the Desktop App, not in the URL', async () => {
        vi.resetModules();
        vi.stubEnv('NEXT_PUBLIC_DOZU_TARGET', 'desktop');
        vi.stubGlobal('dozu', { apiBase: 'http://127.0.0.1:5000', launchToken: 'tok' });
        const fetchEventSource = vi.fn().mockResolvedValue(undefined);
        vi.doMock('@microsoft/fetch-event-source', () => ({ fetchEventSource }));
        const { openEventSource } = await import('../event-source');

        const source = openEventSource('http://127.0.0.1:5000/api/jobs/1/sse');
        const [url, options] = fetchEventSource.mock.calls[0];
        expect(url).toBe('http://127.0.0.1:5000/api/jobs/1/sse');
        expect(url).not.toContain('tok');
        expect(options.headers).toEqual({ 'x-dozu-launch-token': 'tok' });

        const onmessage = vi.fn();
        source.onmessage = onmessage;
        options.onmessage({ data: '{"status":"completed"}' });
        expect(onmessage.mock.calls[0][0].data).toBe('{"status":"completed"}');
        source.close();
        expect(options.signal.aborted).toBe(true);
    });

    it('use the browser EventSource in the Website build', async () => {
        vi.resetModules();
        vi.stubEnv('NEXT_PUBLIC_DOZU_TARGET', 'website');
        const ctor = vi.fn();
        vi.stubGlobal('EventSource', ctor);
        const { openEventSource } = await import('../event-source');
        openEventSource('https://site.example/api/x', { withCredentials: true });
        expect(ctor).toHaveBeenCalledWith('https://site.example/api/x', { withCredentials: true });
    });
});
