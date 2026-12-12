/**
 * The embedding model the Local Service runs (ADR 0006): the same int8 ONNX file and tokenizer the Python
 * service used, pinned by SHA256 (from services/embedding/packaging/model-manifest.json).
 *
 * This file is loaded inside the embedding worker thread too, so it imports nothing through the `@/` alias.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const EMBEDDING_MODEL = {
    id: 'sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2',
    revision: '86741b4e3f5cb7765a600d3a3d55a0f6a6cb443d',
    /** Folder name under the models directory. */
    folder: 'paraphrase-multilingual-MiniLM-L12-v2',
    dimensions: 384,
    /** Tokens per text, including the two special tokens; longer text is cut. */
    maxTokens: 128,
    /** The ONNX Runtime version the vectors are pinned to (apps/api/package.json pins onnxruntime-node to it). */
    onnxRuntime: '1.23.2',
    onnxFile: 'onnx/model_quint8_avx2.onnx',
    files: [
        { path: 'onnx/model_quint8_avx2.onnx', bytes: 118453870, sha256: '98a01d88b7de996cdea58c32ca71208c09968d143798814b2ea09d3439dc334f' },
        { path: 'tokenizer.json', bytes: 9081518, sha256: '2c3387be76557bd40970cec13153b3bbf80407865484b209e655e5e4729076b8' },
        { path: 'tokenizer_config.json', bytes: 480, sha256: 'cac868512d555e9ac37a33c28300d36931ae4b5ddff43f1ca9bdacfe6fcd9dc8' },
    ],
} as const;

/**
 * What each stored vector records as its model (the `embedding_model` column, #83). A vector made with another
 * model, file or ONNX Runtime version is not comparable and must be re-embedded. So must one made before texts were
 * cut into passages (`chunk-128`, #84): it stands for only the first 128 tokens of the text stored with it.
 */
export const EMBEDDING_MODEL_KEY = `${EMBEDDING_MODEL.folder}@${EMBEDDING_MODEL.revision.slice(0, 8)}/onnx-int8/ort-${EMBEDDING_MODEL.onnxRuntime}/chunk-${EMBEDDING_MODEL.maxTokens}`;

export type EmbeddingErrorCode = 'MODEL_DIR_INVALID' | 'MODEL_FILE_MISSING' | 'MODEL_CHECKSUM_MISMATCH' | 'MODEL_LOAD_FAILED' | 'EMBEDDING_FAILED';

/** The model could not be found, verified or run. The message says what to do. */
export class EmbeddingModelError extends Error {
    constructor(
        public readonly code: EmbeddingErrorCode,
        message: string
    ) {
        super(message);
        this.name = 'EmbeddingModelError';
    }
}

/**
 * Where the model files are: DOZU_EMBEDDING_MODEL_DIR (the Desktop App sets it to the packaged resources), else
 * `apps/api/models/<folder>` next to this package (development and the Website build; gitignored, filled by
 * `pnpm --filter api-services model:fetch`).
 */
export function resolveEmbeddingModelDir(env: NodeJS.ProcessEnv = process.env): string {
    if (env.DOZU_EMBEDDING_MODEL_DIR) return path.resolve(env.DOZU_EMBEDDING_MODEL_DIR);
    // src/embedding/model.ts and dist/embedding/model.js both sit two levels below the package root
    return path.resolve(__dirname, '..', '..', 'models', EMBEDDING_MODEL.folder);
}

/** Intra-op threads for ONNX Runtime: DOZU_EMBEDDING_THREADS (1-8), 2 by default like the Python service. */
export function resolveEmbeddingThreads(env: NodeJS.ProcessEnv = process.env): number {
    const raw = env.DOZU_EMBEDDING_THREADS;
    if (!raw) return 2;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > 8) throw new EmbeddingModelError('MODEL_LOAD_FAILED', 'DOZU_EMBEDDING_THREADS must be a whole number from 1 to 8');
    return n;
}

const fetchHint = 'Run `pnpm --filter api-services model:fetch` (development) or reinstall Dozu.';

async function sha256File(file: string): Promise<string> {
    const hash = createHash('sha256');
    for await (const chunk of fs.createReadStream(file, { highWaterMark: 1 << 20 })) hash.update(chunk as Buffer);
    return hash.digest('hex');
}

/** Checks every model file's size and SHA256 before anything is loaded. Throws EmbeddingModelError. */
export async function verifyModelFiles(dir: string): Promise<void> {
    if (!path.isAbsolute(dir)) throw new EmbeddingModelError('MODEL_DIR_INVALID', `The embedding model folder must be an absolute path: ${dir}`);
    const root = path.resolve(dir);
    for (const entry of EMBEDDING_MODEL.files) {
        const file = path.resolve(root, entry.path);
        if (!file.startsWith(root + path.sep)) throw new EmbeddingModelError('MODEL_DIR_INVALID', `Model file escapes the model folder: ${entry.path}`);
        let size: number;
        try {
            const stat = await fs.promises.stat(file);
            if (!stat.isFile()) throw new Error('not a file');
            size = stat.size;
        } catch {
            throw new EmbeddingModelError('MODEL_FILE_MISSING', `The embedding model file ${entry.path} is missing from ${root}. ${fetchHint}`);
        }
        if (size !== entry.bytes || (await sha256File(file)) !== entry.sha256) {
            throw new EmbeddingModelError('MODEL_CHECKSUM_MISMATCH', `The embedding model file ${entry.path} in ${root} does not match its recorded SHA256. ${fetchHint}`);
        }
    }
}
