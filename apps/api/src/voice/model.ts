/**
 * The models Dozu downloads: what a model is (name, repo, revision, files), and the speech-to-text model voice input
 * uses (issue #185): quantized Whisper small at a pinned revision. Sizes and hashes are from the Hugging Face tree API at
 * that revision; a 64-character hash is the file's SHA256, a 40-character one its git blob SHA-1 (small files are not
 * stored in LFS). Used by the voice worker, so no `@/` imports.
 */
import { createHash, Hash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface ModelFile {
    path: string;
    bytes: number;
    hash: string;
}

/** What any downloaded model is: where it comes from and the files it is made of. */
export interface ModelManifest {
    name: string;
    repo: string;
    revision: string;
    files: ModelFile[];
}

/** The ONNX Runtime version the app pins (ADR 0006), which the models that run on it are checked against. */
export const ONNX_RUNTIME_VERSION = '1.23.2';

/** The speech-to-text model: a manifest and the two networks of Whisper. */
export interface VoiceModel extends ModelManifest {
    onnxRuntime: string;
    encoder: string;
    decoder: string;
}

const file = (p: string, bytes: number, hash: string): ModelFile => ({ path: p, bytes, hash });

export const VOICE_MODEL: VoiceModel = {
    name: 'Whisper small',
    repo: 'Xenova/whisper-small',
    revision: '2d67713f236afa48a18992566e7647f6ca848e13',
    onnxRuntime: ONNX_RUNTIME_VERSION,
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

export const downloadBytes = (model: ModelManifest): number => model.files.reduce((sum, f) => sum + f.bytes, 0);

export const fileUrl = (model: ModelManifest, f: ModelFile): string =>
    `https://huggingface.co/${model.repo}/resolve/${model.revision}/${f.path}`;

/** The folder of one model revision, so a later model never reads this one's files. */
export const modelFolder = (model: ModelManifest): string => `${model.repo.split('/')[1]}-${model.revision.slice(0, 8)}`;

export function hasherFor(f: ModelFile): Hash {
    const hash = createHash(f.hash.length === 64 ? 'sha256' : 'sha1');
    if (f.hash.length === 40) hash.update(`blob ${f.bytes}\0`);
    return hash;
}

/** True when every file is there with its size. Cheap: nothing is read. */
export function hasModelFiles(dir: string, model: ModelManifest): boolean {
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
export async function verifyVoiceModel(dir: string, model: ModelManifest): Promise<void> {
    for (const f of model.files) {
        const full = path.join(dir, f.path);
        const hash = hasherFor(f);
        const size = (await fs.promises.stat(full)).size;
        for await (const chunk of fs.createReadStream(full, { highWaterMark: 1 << 20 })) hash.update(chunk as Buffer);
        if (size !== f.bytes || hash.digest('hex') !== f.hash) throw new Error(`The voice model file ${f.path} does not match its recorded hash`);
    }
}

/**
 * Removes the files a download put there and the folders that are left empty, nothing else: the folder may have been
 * named by a developer. `extra` are other files this model's service keeps in the folder.
 */
export async function removeModelFiles(dir: string, model: ModelManifest, extra: string[] = []): Promise<void> {
    for (const f of [...model.files.map(f => f.path), ...extra]) await fs.promises.rm(path.join(dir, f), { force: true });
    // deepest first, so each is empty by the time its turn comes
    const folders = [...new Set([dir, ...model.files.map(f => path.dirname(path.join(dir, f.path)))])].sort((a, b) => b.length - a.length);
    for (const folder of folders) await fs.promises.rmdir(folder).catch(() => undefined);
}
