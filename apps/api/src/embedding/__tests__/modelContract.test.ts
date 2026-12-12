import fs from 'node:fs';
import path from 'node:path';
import { EMBEDDING_MODEL, EMBEDDING_MODEL_KEY, resolveEmbeddingModelDir, resolveEmbeddingThreads } from '../model';

const API_ROOT = path.resolve(__dirname, '../../..');

describe('embedding model contract', () => {
    it('model:fetch pins the same files as the Local Service', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { MODEL } = require(path.join(API_ROOT, 'scripts', 'fetch-embedding-model.cjs'));
        expect(MODEL).toEqual({ id: EMBEDDING_MODEL.id, revision: EMBEDDING_MODEL.revision, folder: EMBEDDING_MODEL.folder, files: EMBEDDING_MODEL.files });
    });

    it('the same files and revision as the Python service manifest', () => {
        const manifest = JSON.parse(fs.readFileSync(path.join(API_ROOT, '../../services/embedding/packaging/model-manifest.json'), 'utf8'));
        expect(manifest.modelId).toBe(EMBEDDING_MODEL.id);
        expect(manifest.revision).toBe(EMBEDDING_MODEL.revision);
        expect(manifest.dimension).toBe(EMBEDDING_MODEL.dimensions);
        expect(manifest.maxSequenceLength).toBe(EMBEDDING_MODEL.maxTokens);
        for (const f of EMBEDDING_MODEL.files) expect(manifest.files).toContainEqual(expect.objectContaining({ path: f.path, bytes: f.bytes, sha256: f.sha256 }));
    });

    it('onnxruntime-node is pinned to the exact version the vectors were made with', () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(API_ROOT, 'package.json'), 'utf8'));
        expect(pkg.dependencies['onnxruntime-node']).toBe(EMBEDDING_MODEL.onnxRuntime);
        expect(pkg.dependencies['@huggingface/tokenizers']).toMatch(/^\d+\.\d+\.\d+$/);
    });

    it('the model key fits the embedding_model column', () => {
        expect(EMBEDDING_MODEL_KEY.length).toBeLessThanOrEqual(100);
        expect(EMBEDDING_MODEL_KEY).toBe('paraphrase-multilingual-MiniLM-L12-v2@86741b4e/onnx-int8/ort-1.23.2');
    });

    it('the model folder is DOZU_EMBEDDING_MODEL_DIR, else apps/api/models/<model>', () => {
        expect(resolveEmbeddingModelDir({ DOZU_EMBEDDING_MODEL_DIR: path.join(API_ROOT, 'x') })).toBe(path.join(API_ROOT, 'x'));
        expect(resolveEmbeddingModelDir({})).toBe(path.join(API_ROOT, 'models', EMBEDDING_MODEL.folder));
    });

    it('threads default to 2 and must be 1-8', () => {
        expect(resolveEmbeddingThreads({})).toBe(2);
        expect(resolveEmbeddingThreads({ DOZU_EMBEDDING_THREADS: '4' })).toBe(4);
        expect(() => resolveEmbeddingThreads({ DOZU_EMBEDDING_THREADS: '0' })).toThrow('1 to 8');
        expect(() => resolveEmbeddingThreads({ DOZU_EMBEDDING_THREADS: 'many' })).toThrow('1 to 8');
    });
});
