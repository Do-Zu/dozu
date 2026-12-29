/**
 * The speech-to-text model voice input downloads (issue #185): quantized Whisper small at a pinned revision. Sizes and
 * hashes are from the Hugging Face tree API at that revision; a 64-character hash is the file's SHA256, a
 * 40-character one its git blob SHA-1 (small files are not stored in LFS). Used by the voice worker, so no `@/` imports.
 */
import { createHash, Hash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface ModelFile {
    path: string;
    bytes: number;
    hash: string;
}

export interface VoiceModel {
    name: string;
    repo: string;
    revision: string;
    /** The ONNX Runtime version the app pins (ADR 0006). */
    onnxRuntime: string;
    encoder: string;
    decoder: string;
    files: ModelFile[];
}

const file = (p: string, bytes: number, hash: string): ModelFile => ({ path: p, bytes, hash });

export const VOICE_MODEL: VoiceModel = {
    name: 'Whisper small',
    repo: 'Xenova/whisper-small',
    revision: '2d67713f236afa48a18992566e7647f6ca848e13',
    onnxRuntime: '1.23.2',
    encoder: 'onnx/encoder_model_quantized.onnx',
    decoder: 'onnx/decoder_model_merged_quantized.onnx',
    files: [
        file('config.json', 2232, 'a239fdd538b77d3c496d13d085848eca67fe993a'),
        file('generation_config.json', 3837, '66f96818620f7b67c276aed4a35bedc4f6986dc3'),
        file('vocab.json', 1036584, '90e797dd4fd05d9dea443d702ca06be2463c5f2f'),
        file('onnx/encoder_model_quantized.onnx', 92324809, '969f5ac12974340386bf7a02ea6626003e5e2dee396ffc6ab0eec282bf55ba06'),
        file('onnx/decoder_model_merged_quantized.onnx', 156780950, 'fcfc6100dc7339e7507e10f8b274350be7c4f8d8b575f0293f94cc0e156d6d24'),
    ],
};

export const downloadBytes = (model: VoiceModel): number => model.files.reduce((sum, f) => sum + f.bytes, 0);

export const fileUrl = (model: VoiceModel, f: ModelFile): string =>
    `https://huggingface.co/${model.repo}/resolve/${model.revision}/${f.path}`;

/** The folder of one model revision, so a later model never reads this one's files. */
export const modelFolder = (model: VoiceModel): string => `${model.repo.split('/')[1]}-${model.revision.slice(0, 8)}`;

export function hasherFor(f: ModelFile): Hash {
    const hash = createHash(f.hash.length === 64 ? 'sha256' : 'sha1');
    if (f.hash.length === 40) hash.update(`blob ${f.bytes}\0`);
    return hash;
}

/** True when every file is there with its size. Cheap: nothing is read. */
export function hasModelFiles(dir: string, model: VoiceModel): boolean {
    return model.files.every(f => {
        try {
            const stat = fs.statSync(path.join(dir, f.path));
            return stat.isFile() && stat.size === f.bytes;
        } catch {
            return false;
        }
    });
}

/** Reads every file and checks its hash, before any of it is loaded. Throws naming the first that does not match. */
export async function verifyVoiceModel(dir: string, model: VoiceModel): Promise<void> {
    for (const f of model.files) {
        const full = path.join(dir, f.path);
        const hash = hasherFor(f);
        const size = (await fs.promises.stat(full)).size;
        for await (const chunk of fs.createReadStream(full, { highWaterMark: 1 << 20 })) hash.update(chunk as Buffer);
        if (size !== f.bytes || hash.digest('hex') !== f.hash) throw new Error(`The voice model file ${f.path} does not match its recorded hash`);
    }
}
