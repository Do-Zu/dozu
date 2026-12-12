import { afterEach, describe, expect, it, vi } from 'vitest';

const SERVICE = 'http://127.0.0.1:5000';

const upload = async (uploadUrl: string, target: 'desktop' | 'website' = 'desktop') => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_DOZU_TARGET', target);
    vi.stubGlobal('dozu', { apiBase: SERVICE, launchToken: 'tok' });
    const put = vi.fn().mockResolvedValue({ status: 200 });
    vi.doMock('axios', () => ({ default: { put }, HttpStatusCode: { Ok: 200 } }));
    vi.doMock('@/api/axios', () => ({ default: {} }));
    vi.doMock('../upload.api', () => ({
        uploadApi: {
            requestPresignedUrl: vi.fn().mockResolvedValue({ data: { uploadUrl, fileKey: 'id:notes.pdf' } }),
        },
    }));
    const { uploadService } = await import('../upload.service');
    const file = new File(['%PDF-1.7'], 'notes.pdf', { type: 'application/pdf' });
    await uploadService.uploadFile(file);
    return put.mock.calls[0];
};

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.doUnmock('axios');
});

describe('uploading to a signed URL', () => {
    it('carries the launch token when the URL is the Local Service', async () => {
        const url = `${SERVICE}/api/upload/local/id%3Anotes.pdf?expires=1&sig=ab`;
        const [sentTo, , options] = await upload(url);

        expect(sentTo).toBe(url);
        expect(options.headers).toEqual({ 'Content-Type': 'application/pdf', 'x-dozu-launch-token': 'tok' });
    });

    it('never carries it to a third-party storage link', async () => {
        const [, , options] = await upload('https://bucket.r2.cloudflarestorage.com/notes.pdf?sig=ab');
        expect(options.headers).toEqual({ 'Content-Type': 'application/pdf' });
    });

    it('never carries it in the Website build', async () => {
        const [, , options] = await upload(`${SERVICE}/api/upload/local/x?expires=1&sig=ab`, 'website');
        expect(options.headers).toEqual({ 'Content-Type': 'application/pdf' });
    });
});
