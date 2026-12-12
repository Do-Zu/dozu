/**
 * Loads the verified model into ONNX Runtime and embeds texts. Runs inside the embedding worker thread (see
 * embedder.worker.ts); tests use it directly. No `@/` imports.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chunkText, type TextChunk } from './chunking';
import { buildBatch, CHUNK_SIZE, checkVectors, meanPoolNormalize, TextTokenizer, tokenCount, tokenIds } from './encoding';
import { EMBEDDING_MODEL, EmbeddingModelError, verifyModelFiles } from './model';

export interface EngineOptions {
    modelDir: string;
    /** ONNX Runtime intra-op threads. */
    threads: number;
}

export interface EmbeddingEngine {
    /** One vector per text, in order. Texts are run in chunks of 16, as the Python service did. */
    embedBatch(texts: string[]): Promise<Float32Array[]>;
    tokenIds(text: string): number[];
    /** The passages of a text that each fit in the model's 128 tokens (chunking.ts). */
    chunk(text: string): TextChunk[];
    /** The ONNX Runtime version actually loaded. */
    onnxRuntime: string;
}

// The native binding is loaded on first use only, so importing this module costs nothing.
const loadOrt = (): typeof import('onnxruntime-node') => require('onnxruntime-node');
const loadTokenizers = (): typeof import('@huggingface/tokenizers') => require('@huggingface/tokenizers');

/** The model's tokenizer alone (no ONNX Runtime), from a verified model folder. */
export function loadTokenizer(modelDir: string): TextTokenizer {
    const { Tokenizer } = loadTokenizers();
    const read = (file: string) => JSON.parse(fs.readFileSync(path.join(path.resolve(modelDir), file), 'utf8'));
    return new Tokenizer(read('tokenizer.json'), read('tokenizer_config.json')) as unknown as TextTokenizer;
}

export async function loadEngine(options: EngineOptions): Promise<EmbeddingEngine> {
    await verifyModelFiles(options.modelDir);
    const dir = path.resolve(options.modelDir);
    let ort: typeof import('onnxruntime-node');
    let tokenizer: TextTokenizer;
    let session: import('onnxruntime-node').InferenceSession;
    try {
        ort = loadOrt();
        tokenizer = loadTokenizer(dir);
        session = await ort.InferenceSession.create(path.join(dir, EMBEDDING_MODEL.onnxFile), {
            executionProviders: ['cpu'],
            intraOpNumThreads: options.threads,
            interOpNumThreads: 1,
            graphOptimizationLevel: 'all',
        });
    } catch (error) {
        throw new EmbeddingModelError('MODEL_LOAD_FAILED', `The embedding model could not be loaded: ${error instanceof Error ? error.message : String(error)}`);
    }
    const onnxRuntime = String(ort.env.versions?.common ?? '');
    if (onnxRuntime !== EMBEDDING_MODEL.onnxRuntime) {
        throw new EmbeddingModelError('MODEL_LOAD_FAILED', `ONNX Runtime ${onnxRuntime} is loaded but vectors are pinned to ${EMBEDDING_MODEL.onnxRuntime}`);
    }

    const runChunk = async (texts: string[]): Promise<Float32Array[]> => {
        const t = buildBatch(texts.map(text => tokenIds(tokenizer, text)));
        const shape = [t.batch, t.length];
        const outputs = await session.run({
            input_ids: new ort.Tensor('int64', t.inputIds, shape),
            attention_mask: new ort.Tensor('int64', t.attentionMask, shape),
            token_type_ids: new ort.Tensor('int64', t.tokenTypeIds, shape),
        });
        const hidden = outputs.last_hidden_state ?? outputs[session.outputNames[0]];
        const vectors = meanPoolNormalize(hidden.data as Float32Array, t.lengths, t.length);
        checkVectors(vectors);
        return vectors;
    };

    const embedBatch = async (texts: string[]): Promise<Float32Array[]> => {
        const out: Float32Array[] = [];
        for (let i = 0; i < texts.length; i += CHUNK_SIZE) out.push(...(await runChunk(texts.slice(i, i + CHUNK_SIZE))));
        return out;
    };

    // like the Python service: a real inference proves the model works before it is called ready
    await embedBatch(['Readiness verifies real CPU inference.']);
    return {
        embedBatch,
        tokenIds: text => tokenIds(tokenizer, text),
        chunk: text => chunkText(text, part => tokenCount(tokenizer, part), EMBEDDING_MODEL.maxTokens),
        onnxRuntime,
    };
}
