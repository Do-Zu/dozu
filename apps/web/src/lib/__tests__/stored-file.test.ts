import { afterEach, describe, expect, it, vi } from 'vitest';

// The Desktop App keeps files in the Local Service behind signed URLs, which also need the launch token.
const SERVICE = 'http://127.0.0.1:5000';
const SIGNED = `${SERVICE}/api/upload/local/id%3Anotes.pdf?expires=1&sig=ab`;

const load = async (target: 'desktop' | 'website') => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_DOZU_TARGET', target);
    vi.stubGlobal('dozu', { apiBase: SERVICE, launchToken: 'tok' });
    const fetchMock = vi.fn().mockResolvedValue(new Response('%PDF-1.7'));
    vi.stubGlobal('fetch', fetchMock);
    return { ...(await import('../stored-file')), fetchMock };
};

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
});

describe('reading a stored file', () => {
    it('sends the launch token to the Local Service and no header its CORS preflight refuses', async () => {
        const { fetchStoredFile, fetchMock } = await load('desktop');
        await fetchStoredFile(SIGNED, { Accept: 'application/pdf, */*' });

        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe(SIGNED);
        expect(options.headers).toEqual({ Accept: 'application/pdf, */*', 'x-dozu-launch-token': 'tok' });
        expect(options.cache).toBe('no-store');
    });

    it.each([
        'https://bucket.r2.cloudflarestorage.com/notes.pdf?X-Amz-Signature=ab',
        'http://127.0.0.1:5001/api/upload/local/x',
        'http://127.0.0.1:5000.evil.example/x',
        'http://127.0.0.1:5000@evil.example/x',
        '/api/upload/local/x',
    ])('never sends the token to %s', async (url) => {
        const { fetchStoredFile, fetchMock } = await load('desktop');
        await fetchStoredFile(url);
        expect(fetchMock.mock.calls[0][1].headers).toEqual({});
    });

    it('sends no token in the Website build', async () => {
        const { fetchStoredFile, fetchMock } = await load('website');
        await fetchStoredFile(SIGNED);
        expect(fetchMock.mock.calls[0][1].headers).toEqual({});
    });
});
