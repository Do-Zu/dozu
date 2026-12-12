import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EmbeddingUnavailable, LocalEmbedder } from '../localEmbedder';
import { EMBEDDING_MODEL } from '../model';
import { describeWithModel, modelDir } from './withModel';

const norm = (v: number[]) => Math.sqrt(v.reduce((s, x) => s + x * x, 0));

describe('LocalEmbedder without the model', () => {
    let tmp: string;
    beforeEach(() => {
        tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-embedder-'));
    });
    afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

    it('loads nothing until the first text is embedded', () => {
        const embedder = new LocalEmbedder({ modelDir: tmp });
        expect(embedder.status()).toMatchObject({ state: 'idle', dimensions: 384 });
    });

    it('answers an empty list without starting the worker', async () => {
        const embedder = new LocalEmbedder({ modelDir: tmp });
        await expect(embedder.embed([])).resolves.toEqual([]);
        expect(embedder.status().state).toBe('idle');
    });

    it('fails with a clear 503 when a model file is missing, and says how to get it', async () => {
        const embedder = new LocalEmbedder({ modelDir: tmp });
        const error = await embedder.embedOne('hello').catch(e => e);
        expect(error).toBeInstanceOf(EmbeddingUnavailable);
        expect(error.code).toBe('MODEL_FILE_MISSING');
        expect(error.statusCode).toBe(503);
        expect(error.message).toContain('onnx/model_quint8_avx2.onnx is missing');
        expect(error.message).toContain('model:fetch');
        expect(embedder.status()).toMatchObject({ state: 'idle', lastError: error.message });
    }, 30000);

    it('refuses a file whose SHA256 does not match', async () => {
        for (const f of EMBEDDING_MODEL.files) {
            fs.mkdirSync(path.dirname(path.join(tmp, f.path)), { recursive: true });
            fs.writeFileSync(path.join(tmp, f.path), Buffer.alloc(f.bytes)); // right size, wrong bytes
        }
        const error = await new LocalEmbedder({ modelDir: tmp }).embedOne('hello').catch(e => e);
        expect(error.code).toBe('MODEL_CHECKSUM_MISMATCH');
        expect(error.message).toContain('does not match its recorded SHA256');
    }, 60000);

    it('rejects pending requests when the worker dies, and starts a new worker on the next call', async () => {
        const embedder = new LocalEmbedder({ workerFile: path.join(__dirname, 'fixtures', 'crashing.worker.js'), modelDir: tmp, threads: 1 });
        const first = await embedder.embedOne('a').catch(e => e);
        expect(first).toBeInstanceOf(EmbeddingUnavailable);
        expect(first.message).toContain('embedding worker stopped');
        expect(embedder.status().state).toBe('idle');
        const second = await embedder.embedOne('b').catch(e => e);
        expect(second.message).toContain('embedding worker stopped'); // a new worker was started and asked again
    }, 30000);
});

describeWithModel('LocalEmbedder with the model (worker thread)', () => {
    it('embeds in a worker thread, after a failed load is retried', async () => {
        // a folder on the model's own drive, so the 118 MB file can be hard-linked instead of copied
        const dir = fs.mkdtempSync(path.join(path.dirname(modelDir), '.test-'));
        const embedder = new LocalEmbedder({ modelDir: dir, threads: 2 });
        try {
            for (const f of EMBEDDING_MODEL.files.filter(f => f.path !== EMBEDDING_MODEL.onnxFile)) fs.copyFileSync(path.join(modelDir, f.path), path.join(dir, f.path));
            const failed = await embedder.embedOne('xin chào').catch(e => e);
            expect(failed.code).toBe('MODEL_FILE_MISSING');

            fs.mkdirSync(path.join(dir, 'onnx'));
            fs.linkSync(path.join(modelDir, EMBEDDING_MODEL.onnxFile), path.join(dir, EMBEDDING_MODEL.onnxFile));
            const loading = embedder.embed(['xin chào', 'Tiếng Việt'.normalize('NFD'), 'Tiếng Việt']);
            expect(embedder.status().state).toBe('loading');
            const [a, nfd, nfc] = await loading;
            expect(embedder.status()).toMatchObject({ state: 'ready' });
            expect(embedder.status().lastError).toBeUndefined();
            expect(a).toHaveLength(384);
            expect(norm(a)).toBeCloseTo(1, 5);
            expect(nfd).toEqual(nfc);
        } finally {
            await embedder.close();
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }, 120000);

    it('keeps the event loop free while the model loads', async () => {
        const embedder = new LocalEmbedder({ modelDir });
        try {
            let ticks = 0;
            const timer = setInterval(() => ticks++, 10);
            const started = Date.now();
            await embedder.embedOne('Readiness on another thread.');
            clearInterval(timer);
            const elapsed = Date.now() - started;
            // a load on this thread would block the timer for most of the time
            expect(ticks).toBeGreaterThan((elapsed / 10) * 0.5);
        } finally {
            await embedder.close();
        }
    }, 120000);
});
