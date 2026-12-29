/**
 * Whisper on plain onnxruntime-node: features, encoder, greedy decoder. Runs inside the voice worker thread (see
 * transcriber.worker.ts). No `@/` imports.
 */
import fs from 'node:fs';
import path from 'node:path';
import type * as Ort from 'onnxruntime-node';
import { splitWindows } from './audio';
import { greedyDecode } from './decode';
import { logMel, N_FRAMES, N_MELS, SAMPLE_RATE } from './features';
import type { VoiceModel } from './model';
import { createTextDecoder } from './tokens';

/** The languages of the interface. Detection chooses between them, so noise is never read as a third language. */
export const LANGUAGES = ['en', 'vi'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Speech is rarely faster than this many tokens a second; a longer reply is a loop the guard did not see. */
const TOKENS_PER_SECOND = 12;

export interface VoiceEngine {
    transcribe(samples: Float32Array, cancelled?: () => boolean): Promise<{ text: string; language: Language }>;
    /** Runs the encoder and a fixed number of decoder steps on a made-up sound: what the speed test times. */
    benchmark(samples: Float32Array, steps: number): Promise<void>;
    release(): Promise<void>;
}

// The native binding is loaded on first use only, so importing this module costs nothing.
const loadOrt = (): typeof Ort => require('onnxruntime-node');

/**
 * Why these options: see "Measured" in docs/voice-input.md. Without the arena the working memory is given back after
 * each run: the peak is about 0.7 GB lower and about 0.6 GB (not 2.4 GB) is held while loaded, for slower decoding.
 */
export const SESSION_OPTIONS: Ort.InferenceSession.SessionOptions = {
    executionProviders: ['cpu'],
    interOpNumThreads: 1,
    enableCpuMemArena: false,
    enableMemPattern: false,
};

export async function loadVoiceEngine(dir: string, model: VoiceModel, sessionOptions = SESSION_OPTIONS): Promise<VoiceEngine> {
    const ort = loadOrt();
    const version = String(ort.env.versions?.common ?? '');
    if (version !== model.onnxRuntime) throw new Error(`ONNX Runtime ${version} is loaded but voice input is pinned to ${model.onnxRuntime}`);

    const json = (name: string) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    const config = json('config.json');
    const generation = json('generation_config.json');
    const decodeText = createTextDecoder(json('vocab.json'));
    const open = (name: string) => ort.InferenceSession.create(path.join(dir, name), sessionOptions);
    const encoder = await open(model.encoder);
    const decoder = await open(model.decoder);

    const layers: number = config.decoder_layers;
    const heads: number = config.decoder_attention_heads;
    const size: number = config.d_model / heads;
    const sot: number = config.decoder_start_token_id;
    const eos: number = config.eos_token_id;
    const languageId = (language: Language): number => generation.lang_to_id[`<|${language}|>`];

    const encode = async (samples: Float32Array) => {
        const features = new ort.Tensor('float32', logMel(samples), [1, N_MELS, N_FRAMES]);
        return (await encoder.run({ input_features: features })).last_hidden_state;
    };

    /** One decoder with its own cache over one encoded window. */
    const session = (hidden: Ort.Tensor) => {
        const past: Record<string, Ort.Tensor> = {};
        for (let i = 0; i < layers; i++)
            for (const part of ['decoder.key', 'decoder.value', 'encoder.key', 'encoder.value'])
                past[`past_key_values.${i}.${part}`] = new ort.Tensor('float32', new Float32Array(0), [1, heads, 0, size]);
        return async (ids: number[], cached: boolean): Promise<Float32Array> => {
            const out = await decoder.run({
                ...past,
                input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, id => BigInt(id)), [1, ids.length]),
                encoder_hidden_states: hidden,
                use_cache_branch: new ort.Tensor('bool', [cached], [1]),
            });
            for (const [name, tensor] of Object.entries(out)) {
                // with the cache in use the cross-attention outputs are empty: the first ones are kept
                if (name.startsWith('present.') && !(cached && name.includes('.encoder.'))) past[name.replace('present.', 'past_key_values.')] = tensor;
            }
            const logits = out.logits.data as Float32Array;
            return logits.subarray(logits.length - out.logits.dims[2]);
        };
    };

    return {
        async transcribe(samples, cancelled) {
            let language: Language | undefined;
            const texts: string[] = [];
            for (const window of splitWindows(samples)) {
                if (cancelled?.()) break;
                const hidden = await encode(window);
                if (!language) {
                    const logits = await session(hidden)([sot], false);
                    language = LANGUAGES.reduce((best, l) => (logits[languageId(l)] > logits[languageId(best)] ? l : best));
                }
                const prompt = [sot, languageId(language), generation.task_to_id.transcribe, generation.no_timestamps_token_id];
                const { tokens } = await greedyDecode({
                    prompt,
                    eos,
                    suppress: new Set<number>(generation.suppress_tokens ?? []),
                    beginSuppress: new Set<number>(generation.begin_suppress_tokens ?? []),
                    maxTokens: Math.min(config.max_target_positions - prompt.length, 20 + Math.ceil((window.length / SAMPLE_RATE) * TOKENS_PER_SECOND)),
                    step: session(hidden),
                    cancelled,
                });
                texts.push(decodeText(tokens));
            }
            return { text: texts.filter(Boolean).join(' '), language: language ?? 'en' };
        },

        async benchmark(samples, steps) {
            const step = session(await encode(samples));
            let ids = [sot, languageId('en'), generation.task_to_id.transcribe, generation.no_timestamps_token_id];
            for (let i = 0; i < steps; i++) {
                await step(ids, i > 0);
                ids = [generation.no_timestamps_token_id - 1];
            }
        },

        async release() {
            await Promise.all([encoder.release(), decoder.release()]);
        },
    };
}
