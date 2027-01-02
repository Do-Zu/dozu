import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { judgeDevice } from '../device';
import { ModelDownloader } from '../download';
import { downloadBytes, fileUrl, hasModelFiles, modelFolder, ModelManifest, removeModelFiles, verifyVoiceModel } from '../model';

/** Two made-up models that share nothing: what the downloader does must not depend on which one it is given. */
const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const blob = (data: Buffer) => createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');

const contents: Record<string, Buffer> = {
    'a/one.bin': Buffer.alloc(2000, 1),
    'a/two.json': Buffer.from('{"two":2}'),
    'b/three.bin': Buffer.alloc(4000, 3),
    'LICENSE': Buffer.from('licence text'),
};
const manifest = (name: string, repo: string, paths: string[]): ModelManifest => ({
    name,
    repo,
    revision: 'abcdef0123456789abcdef0123456789abcdef01',
    files: paths.map(p => ({ path: p, bytes: contents[p].length, hash: p.endsWith('.bin') ? sha256(contents[p]) : blob(contents[p]) })),
});
const FIRST = manifest('First', 'someone/first-model', ['a/one.bin', 'a/two.json']);
const SECOND = manifest('Second', 'other/second-model', ['b/three.bin', 'LICENSE']);

const serve = (change: (name: string, data: Buffer) => Buffer = (_, d) => d) =>
    (async (url: string) => new Response(new Uint8Array(change(url, contents[url])))) as unknown as typeof fetch;

let root: string;
beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-models-'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const downloader = (model: ModelManifest, options: { fetch?: typeof fetch } = {}) =>
    new ModelDownloader({ dir: path.join(root, modelFolder(model)), model, fetch: options.fetch ?? serve(), url: f => f.path });

describe('the manifest helpers', () => {
    it('name the folder and the address from the model alone', () => {
        expect(modelFolder(FIRST)).toBe('first-model-abcdef01');
        expect(modelFolder(SECOND)).toBe('second-model-abcdef01');
        expect(fileUrl(SECOND, SECOND.files[1])).toBe('https://huggingface.co/other/second-model/resolve/abcdef0123456789abcdef0123456789abcdef01/LICENSE');
        expect(downloadBytes(SECOND)).toBe(4000 + 12);
    });
});

describe('the downloader with two different models', () => {
    it.each([FIRST, SECOND])('installs $name only when every file matches its hash', async model => {
        const d = downloader(model);
        d.start();
        await d.settled();
        expect(d.state()).toEqual({ state: 'idle' });
        const dir = path.join(root, modelFolder(model));
        expect(hasModelFiles(dir, model)).toBe(true);
        await expect(verifyVoiceModel(dir, model)).resolves.toBeUndefined();
        expect(fs.existsSync(`${dir}.partial`)).toBe(false);
    });

    it('keeps the files of one model out of the folder of the other', async () => {
        for (const model of [FIRST, SECOND]) {
            const d = downloader(model);
            d.start();
            await d.settled();
        }
        expect(hasModelFiles(path.join(root, modelFolder(FIRST)), SECOND)).toBe(false);
        expect(fs.readdirSync(root).sort()).toEqual([modelFolder(FIRST), modelFolder(SECOND)]);
    });

    it('installs nothing from a corrupt file of the second model', async () => {
        const d = downloader(SECOND, { fetch: serve((name, data) => (name === 'LICENSE' ? Buffer.from('licence tampered') : data)) });
        d.start();
        await d.settled();
        expect(d.state()).toMatchObject({ state: 'failed', code: 'corrupt' });
        expect(fs.existsSync(path.join(root, modelFolder(SECOND)))).toBe(false);
        expect(fs.existsSync(`${path.join(root, modelFolder(SECOND))}.partial`)).toBe(false);
    });

    it('names the model in its log and never prints more than the file', async () => {
        const lines: string[] = [];
        const d = new ModelDownloader({
            dir: path.join(root, 'x'),
            model: SECOND,
            label: 'reading voice',
            log: line => lines.push(line),
            fetch: (async () => new Response('', { status: 404 })) as unknown as typeof fetch,
            url: f => f.path,
        });
        d.start();
        await d.settled();
        expect(lines).toEqual(['reading voice download failed: 404 for b/three.bin']);
    });
});

describe('the disk a model needs', () => {
    const found = { totalMemoryBytes: 16 * 2 ** 30, freeDiskBytes: 600e6, processors: 8 };

    it('is the parameter of the device check, 500 MB when none is given', () => {
        expect(judgeDevice(found).enoughDisk).toBe(true);
        expect(judgeDevice(found, 700e6).enoughDisk).toBe(false);
        expect(judgeDevice({ ...found, freeDiskBytes: 700e6 }, 700e6).enoughDisk).toBe(true);
        // the memory rule does not depend on the model
        expect(judgeDevice({ ...found, totalMemoryBytes: 4 * 2 ** 30 }, 700e6).weak).toBe(true);
    });
});

describe('removing a model', () => {
    it('takes what it put there and leaves the rest', async () => {
        const d = downloader(SECOND);
        d.start();
        await d.settled();
        const dir = path.join(root, modelFolder(SECOND));
        fs.writeFileSync(path.join(dir, 'speed.json'), '{}');
        fs.writeFileSync(path.join(dir, 'mine.txt'), 'kept');
        await removeModelFiles(dir, SECOND, ['speed.json']);
        expect(fs.readdirSync(dir)).toEqual(['mine.txt']);
    });
});
