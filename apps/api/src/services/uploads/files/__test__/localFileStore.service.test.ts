/* eslint-disable no-undef */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Readable } from 'stream';
import { LocalFileStore } from '../localFileStore.service';

const request = { fileName: 'notes.pdf', fileSize: 1000, fileType: 'pdf', contentType: 'application/pdf' };

describe('LocalFileStore (files live in the Learner data folder, no cloud storage)', () => {
    let root: string;
    let now: number;
    let store: LocalFileStore;

    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-files-'));
        now = 1_000_000;
        store = new LocalFileStore({ rootDir: root, baseUrl: 'http://127.0.0.1:4000', now: () => now, secret: 's3cret' });
    });
    afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

    const query = (url: string) => Object.fromEntries(new URL(url).searchParams) as { expires: string; sig: string };

    it('hands out a signed local upload URL, then stores what is sent to it and serves it back by key', async () => {
        const target = store.createUploadTarget(request);

        expect(target.uploadUrl.startsWith('http://127.0.0.1:4000/api/upload/local/')).toBe(true);
        expect(target.fileKey).toBe(`${target.fileId}:notes.pdf`);

        const { expires, sig } = query(target.uploadUrl);
        store.verifySignature('put', target.fileKey, expires, sig);
        await store.saveStream(target.fileKey, Readable.from([Buffer.from('%PDF-hello')]), 'application/pdf');

        const file = await store.read(target.fileKey);
        expect(file.content.toString()).toBe('%PDF-hello');
        expect(file).toMatchObject({ fileName: 'notes.pdf', contentType: 'application/pdf', size: 10 });
        expect(fs.readdirSync(root).length).toBeGreaterThan(0);
    });

    it('rejects an expired or tampered signature, and a signature made for another operation or key', () => {
        const { fileKey, uploadUrl } = store.createUploadTarget(request);
        const { expires, sig } = query(uploadUrl);

        expect(() => store.verifySignature('put', fileKey, expires, sig)).not.toThrow();
        expect(() => store.verifySignature('get', fileKey, expires, sig)).toThrow(/signature/i);
        expect(() => store.verifySignature('put', `${fileKey}x`, expires, sig)).toThrow(/signature/i);
        expect(() => store.verifySignature('put', fileKey, expires, `${sig}0`)).toThrow(/signature/i);
        now += 6 * 60 * 1000;
        expect(() => store.verifySignature('put', fileKey, expires, sig)).toThrow(/expired/i);
    });

    it('never lets a file key leave the data folder', async () => {
        for (const key of ['../../etc/passwd', 'a:b', 'not-a-uuid:file.pdf', '']) {
            await expect(store.read(key)).rejects.toThrow();
        }
        await expect(
            store.saveStream('11111111-1111-4111-8111-111111111111:../evil.pdf', Readable.from([Buffer.from('x')]), 'application/pdf')
        ).resolves.toBeUndefined();
        expect(fs.existsSync(path.join(root, 'evil.pdf'))).toBe(false);
    });

    it('refuses a request whose size, type or extension is not allowed', () => {
        expect(() => store.createUploadTarget({ ...request, fileSize: 10 ** 12 })).toThrow(/exceeds/);
        expect(() => store.createUploadTarget({ ...request, contentType: 'application/x-msdownload' })).toThrow(/not allowed/);
        expect(() => store.createUploadTarget({ ...request, fileName: 'run.exe' })).toThrow(/extension/);
    });

    it('stops a stream that is larger than the allowed size and leaves nothing behind', async () => {
        const small = new LocalFileStore({ rootDir: root, baseUrl: 'http://x', secret: 's', maxFileSize: 4 });
        const key = '22222222-2222-4222-8222-222222222222:big.pdf';

        await expect(small.saveStream(key, Readable.from([Buffer.from('12345678')]), 'application/pdf')).rejects.toThrow(/exceeds/);
        await expect(small.read(key)).rejects.toThrow();
    });

    it('gives a signed download URL that verifies for reading only', async () => {
        const { fileKey } = store.createUploadTarget(request);
        await store.saveStream(fileKey, Readable.from([Buffer.from('abc')]), 'application/pdf');

        const { downloadUrl, expiresIn } = store.createDownloadUrl(fileKey, 60);
        const { expires, sig } = query(downloadUrl);

        expect(expiresIn).toBe(3600);
        expect(() => store.verifySignature('get', fileKey, expires, sig)).not.toThrow();
        expect(() => store.verifySignature('put', fileKey, expires, sig)).toThrow(/signature/i);
    });

    it('stores a multer buffer (feedback image) and returns its key and download URL', async () => {
        const result = await store.saveBuffer({ buffer: Buffer.from('img'), originalname: 'shot.png', mimetype: 'image/png', size: 3 } as never);

        expect(result.downloadUrl).toContain('/api/upload/local/');
        expect((await store.read(result.fileKey)).content.toString()).toBe('img');
    });
});
