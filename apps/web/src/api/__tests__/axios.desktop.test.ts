import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = { fulfilled: (c: any) => any; rejected: (e: any) => any };
const handlers = (instance: any, kind: 'request' | 'response'): Handler[] =>
    instance.interceptors[kind].handlers.filter(Boolean);

const loadAxios = async (target: 'desktop' | 'website') => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_DOZU_TARGET', target);
    return (await import('../axios')).default;
};

const store: Record<string, string> = {};
beforeEach(() => {
    for (const k of Object.keys(store)) delete store[k];
    store.user = JSON.stringify({ userId: 1, accessToken: 'old-token' });
    vi.stubGlobal('localStorage', {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => void (store[k] = v),
        removeItem: (k: string) => void delete store[k],
    });
});
afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
});

describe('the API client in the Desktop App', () => {
    it('sends no Authorization header, even if an old token is left in localStorage', async () => {
        const axios = await loadAxios('desktop');
        const config = await handlers(axios, 'request')[0].fulfilled({ headers: {}, data: {} });
        expect(config.headers.Authorization).toBeUndefined();
    });

    it('attaches the per-launch token the preload handed over, so the Local Service accepts the request', async () => {
        vi.stubGlobal('dozu', { apiBase: 'http://127.0.0.1:5000', launchToken: 'launch-tok' });
        const axios = await loadAxios('desktop');
        const config = await handlers(axios, 'request')[0].fulfilled({ headers: {}, data: {} });
        expect(config.headers['x-dozu-launch-token']).toBe('launch-tok');
    });

    it('just rejects a 401: there is no sign-in to refresh, and nothing stored is touched', async () => {
        const axios = await loadAxios('desktop');
        const error = { config: {}, response: { status: 401, data: { message: 'nope' } } };
        await expect(handlers(axios, 'response')[0].rejected(error)).rejects.toBe(error);
        expect(store.user).toContain('old-token');
    });
});

describe('the API client in the Website', () => {
    it('sends no launch token', async () => {
        vi.stubGlobal('dozu', { launchToken: 'launch-tok' });
        const axios = await loadAxios('website');
        const config = await handlers(axios, 'request')[0].fulfilled({ headers: {}, data: {} });
        expect(config.headers['x-dozu-launch-token']).toBeUndefined();
    });

    it('sends no Authorization header either, even if an old token is left in localStorage', async () => {
        const axios = await loadAxios('website');
        const config = await handlers(axios, 'request')[0].fulfilled({ headers: {}, data: {} });
        expect(config.headers.Authorization).toBeUndefined();
    });
});
