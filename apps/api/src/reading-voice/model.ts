/**
 * The model that reads explanations aloud (docs/whiteboard-reading-voice.md): Supertonic 3 at a pinned revision. Sizes and
 * hashes are from the Hugging Face tree API at that revision (64 characters: SHA256; 40: git blob SHA-1). Used by the
 * worker, so no `@/` imports.
 */
import { ModelFile, ModelManifest, ONNX_RUNTIME_VERSION } from '../voice/model';

export interface ReadingVoiceModel extends ModelManifest {
    /** The ONNX Runtime version the app pins (ADR 0006). */
    onnxRuntime: string;
}

/** The four voices of the model that the Learner can choose, and the languages the player reads. */
export const VOICES = ['F1', 'F2', 'M1', 'M2'] as const;
export type Voice = (typeof VOICES)[number];
export const LANGUAGES = ['en', 'vi'] as const;
export type Language = (typeof LANGUAGES)[number];

/** The four networks and what they need, by path. */
export const NETWORKS = {
    durations: 'onnx/duration_predictor.onnx',
    textEncoder: 'onnx/text_encoder.onnx',
    vectorEstimator: 'onnx/vector_estimator.onnx',
    vocoder: 'onnx/vocoder.onnx',
} as const;
export const CONFIG_FILE = 'onnx/tts.json';
export const INDEXER_FILE = 'onnx/unicode_indexer.json';
export const styleFile = (voice: Voice): string => `voice_styles/${voice}.json`;

const file = (p: string, bytes: number, hash: string): ModelFile => ({ path: p, bytes, hash });

export const READING_VOICE_MODEL: ReadingVoiceModel = {
    name: 'Supertonic 3',
    repo: 'Supertone/supertonic-3',
    revision: '3cadd1ee6394adea1bd021217a0e650ede09a323',
    onnxRuntime: ONNX_RUNTIME_VERSION,
    files: [
        file('onnx/duration_predictor.onnx', 3700147, 'c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db'),
        file('onnx/text_encoder.onnx', 36416150, 'c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff'),
        file('onnx/tts.json', 8253, '28575b0793c92607a0f0a292550df9bd17709a79'),
        file('onnx/unicode_indexer.json', 277676, '3aaf4d33024aff0be455633c24b3636b3a810150'),
        file('onnx/vector_estimator.onnx', 256534781, '883ac868ea0275ef0e991524dc64f16b3c0376efd7c320af6b53f5b780d7c61c'),
        file('onnx/vocoder.onnx', 101424195, '085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba'),
        file('voice_styles/F1.json', 292046, '421365f307ed1535d8da16845031d0e9fa3e60c5'),
        file('voice_styles/F2.json', 292423, 'b09a3a433df8a4856d1d7d64736a56ddf37a4ea3'),
        file('voice_styles/M1.json', 291748, 'bddfff85a7c4c140c11620bd7005d86681dccdac'),
        file('voice_styles/M2.json', 292055, '602ff6c4d6d48cdb71c37461f7c175d71fe8b34b'),
        // the licence travels with the weights
        file('LICENSE', 15007, '1e2cbe6cef94c8cdf3ed1fcebc0f5317ca7ad5a1'),
    ],
};

/** Free disk that must be there before the download starts: the model and room to write it. */
export const READING_VOICE_REQUIRED_DISK_BYTES = 700e6;
/** About this much is added while the model is loaded and working (measured peak about 570 MB). */
export const READING_VOICE_MEMORY_BYTES = 600e6;
