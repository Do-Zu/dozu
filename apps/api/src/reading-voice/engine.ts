/**
 * Supertonic 3 on plain onnxruntime-node: duration predictor, text encoder, vector estimator (8 denoising steps) and
 * vocoder. Runs inside the reading voice worker thread (see speaker.worker.ts). No `@/` imports.
 *
 * Adapted from the sample code of the model (`nodejs/helper.js` of https://github.com/supertone-inc/supertonic), which
 * is under this licence (the weights themselves are under Open RAIL-M, and their LICENSE is downloaded with them):
 *
 *   MIT License
 *
 *   Copyright (c) 2025 Supertone Inc.
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy
 *   of this software and associated documentation files (the "Software"), to deal
 *   in the Software without restriction, including without limitation the rights
 *   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 *   copies of the Software, and to permit persons to whom the Software is
 *   furnished to do so, subject to the following conditions:
 *
 *   The above copyright notice and this permission notice shall be included in all
 *   copies or substantial portions of the Software.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 *   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 *   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 *   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 *   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 *   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 *   SOFTWARE.
 */
import fs from 'node:fs';
import path from 'node:path';
import type * as Ort from 'onnxruntime-node';
import { finishSpeech } from './audio';
import { CONFIG_FILE, INDEXER_FILE, Language, NETWORKS, ReadingVoiceModel, styleFile, Voice } from './model';
import { planSpeech } from './text';

/** What the Learner hears was made with this many denoising steps (docs/whiteboard-reading-voice.md). */
export const DENOISING_STEPS = 8;
/**
 * How fast the voice speaks. Vietnamese at the model's own 1.05 dropped or repeated 11 to 37% of the words, at 1.4 0 to 5%.
 */
export const SPEAKING_SPEED: Record<Language, number> = { en: 1.05, vi: 1.4 };
/** The noise the sound starts from is the same every time, so the same text is said the same way. */
const NOISE_SEED = 1;

export interface SpeechRequest {
    text: string;
    language: Language;
    voice: Voice;
}

export interface Speech {
    /** Mono, levelled, with the silence at both ends cut. */
    samples: Float32Array;
    sampleRate: number;
}

export class SpeechCancelled extends Error {
    constructor() {
        super('Cancelled');
        this.name = 'SpeechCancelled';
    }
}

export interface ReadingEngine {
    speak(request: SpeechRequest, cancelled?: () => boolean): Promise<Speech>;
    /** Each piece as the model made it, cut to its predicted length: for measuring, not for the player. */
    speakRaw(request: SpeechRequest, cancelled?: () => boolean): Promise<{ chunks: Float32Array[]; sampleRate: number }>;
    release(): Promise<void>;
}

// The native binding is loaded on first use only, so importing this module costs nothing.
const loadOrt = (): typeof Ort => require('onnxruntime-node');

export const SESSION_OPTIONS: Ort.InferenceSession.SessionOptions = { executionProviders: ['cpu'] };

/** A noise that can be made again (mulberry32). */
function random(seed: number): () => number {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export async function loadReadingEngine(dir: string, model: ReadingVoiceModel, sessionOptions = SESSION_OPTIONS): Promise<ReadingEngine> {
    const ort = loadOrt();
    const version = String(ort.env.versions?.common ?? '');
    if (version !== model.onnxRuntime) throw new Error(`ONNX Runtime ${version} is loaded but the reading voice is pinned to ${model.onnxRuntime}`);

    const json = (name: string) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    const config = json(CONFIG_FILE);
    const indexer: number[] = json(INDEXER_FILE);
    const sampleRate: number = config.ae.sample_rate;
    const chunkSize: number = config.ae.base_chunk_size * config.ttl.chunk_compress_factor;
    const latentDim: number = config.ttl.latent_dim * config.ttl.chunk_compress_factor;

    const open = (name: string) => ort.InferenceSession.create(path.join(dir, name), sessionOptions);
    const [durations, textEncoder, vectorEstimator, vocoder] = await Promise.all([
        open(NETWORKS.durations),
        open(NETWORKS.textEncoder),
        open(NETWORKS.vectorEstimator),
        open(NETWORKS.vocoder),
    ]);

    const styles = new Map<Voice, { ttl: Ort.Tensor; dp: Ort.Tensor }>();
    const styleOf = (voice: Voice) => {
        let style = styles.get(voice);
        if (!style) {
            const file = json(styleFile(voice));
            const tensor = (s: { data: unknown[]; dims: number[] }) =>
                new ort.Tensor('float32', Float32Array.from((s.data as number[][][]).flat(2)), [1, s.dims[1], s.dims[2]]);
            style = { ttl: tensor(file.style_ttl), dp: tensor(file.style_dp) };
            styles.set(voice, style);
        }
        return style;
    };

    /** One prepared piece of text, as sound: up to the length the model predicted. */
    async function makePiece(prepared: string, voice: Voice, speed: number, cancelled?: () => boolean): Promise<Float32Array> {
        const style = styleOf(voice);
        // characters the model has no id for are left out
        const ids = [...prepared].map(ch => indexer[ch.codePointAt(0)!]).filter(id => id !== undefined && id >= 0);
        const textIds = new ort.Tensor('int64', BigInt64Array.from(ids, id => BigInt(id)), [1, ids.length]);
        const textMask = new ort.Tensor('float32', new Float32Array(ids.length).fill(1), [1, 1, ids.length]);

        const predicted = await durations.run({ text_ids: textIds, style_dp: style.dp, text_mask: textMask });
        const seconds = (predicted.duration.data as Float32Array)[0] / speed;
        const text = (await textEncoder.run({ text_ids: textIds, style_ttl: style.ttl, text_mask: textMask })).text_emb;

        const wavLength = Math.floor(seconds * sampleRate);
        const latentLength = Math.floor((seconds * sampleRate + chunkSize - 1) / chunkSize);
        const used = Math.floor((wavLength + chunkSize - 1) / chunkSize);
        const next = random(NOISE_SEED);
        const noise = new Float32Array(latentDim * latentLength);
        for (let d = 0; d < latentDim; d++) {
            for (let t = 0; t < used; t++) {
                // Box-Muller, with a floor so the logarithm is finite
                noise[d * latentLength + t] = Math.sqrt(-2 * Math.log(Math.max(1e-10, next()))) * Math.cos(2 * Math.PI * next());
            }
        }
        const mask = new Float32Array(latentLength).fill(1, 0, used);
        const latentMask = new ort.Tensor('float32', mask, [1, 1, latentLength]);
        const total = new ort.Tensor('float32', Float32Array.of(DENOISING_STEPS), [1]);

        let latent: Ort.Tensor = new ort.Tensor('float32', noise, [1, latentDim, latentLength]);
        for (let step = 0; step < DENOISING_STEPS; step++) {
            // a cancel is read between two steps
            if (cancelled?.()) throw new SpeechCancelled();
            const out = await vectorEstimator.run({
                noisy_latent: latent,
                text_emb: text,
                style_ttl: style.ttl,
                text_mask: textMask,
                latent_mask: latentMask,
                total_step: total,
                current_step: new ort.Tensor('float32', Float32Array.of(step), [1]),
            });
            latent = out.denoised_latent;
        }
        if (cancelled?.()) throw new SpeechCancelled();
        const wav = (await vocoder.run({ latent })).wav_tts.data as Float32Array;
        // the vocoder makes a whole number of chunks: the predicted length is kept
        return Float32Array.from(wav.subarray(0, Math.min(wav.length, wavLength)));
    }

    async function speakRaw({ text, language, voice }: SpeechRequest, cancelled?: () => boolean) {
        const { chunks } = planSpeech(text, language);
        const pieces: Float32Array[] = [];
        // one piece at a time: memory stays at the size of one
        for (const chunk of chunks) {
            if (cancelled?.()) throw new SpeechCancelled();
            pieces.push(await makePiece(chunk, voice, SPEAKING_SPEED[language], cancelled));
        }
        return { chunks: pieces, sampleRate };
    }

    return {
        speakRaw,
        async speak(request, cancelled) {
            const { chunks } = await speakRaw(request, cancelled);
            return { samples: finishSpeech(chunks, sampleRate), sampleRate };
        },
        async release() {
            await Promise.all([durations.release(), textEncoder.release(), vectorEstimator.release(), vocoder.release()]);
        },
    };
}
