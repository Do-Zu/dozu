import { downloadBytes, fileUrl, modelFolder } from '../../voice/model';
import { READING_VOICE_MODEL, styleFile, VOICES } from '../model';

describe('the pinned reading voice', () => {
    it('is Supertonic 3 at the revision that was tested', () => {
        expect(READING_VOICE_MODEL.name).toBe('Supertonic 3');
        expect(READING_VOICE_MODEL.repo).toBe('Supertone/supertonic-3');
        expect(READING_VOICE_MODEL.revision).toBe('3cadd1ee6394adea1bd021217a0e650ede09a323');
        expect(modelFolder(READING_VOICE_MODEL)).toBe('supertonic-3-3cadd1ee');
    });

    it('adds up to about 400 MB in eleven files', () => {
        expect(READING_VOICE_MODEL.files).toHaveLength(11);
        expect(downloadBytes(READING_VOICE_MODEL)).toBe(399544481);
    });

    it('has a recorded hash of a known kind for every file: SHA256 for the large ones, git blob SHA-1 for the small', () => {
        for (const f of READING_VOICE_MODEL.files) {
            expect(f.hash).toMatch(f.path.endsWith('.onnx') ? /^[0-9a-f]{64}$/ : /^[0-9a-f]{40}$/);
        }
    });

    it('needs the four networks, the indexer, the settings, the voices and the licence', () => {
        const paths = READING_VOICE_MODEL.files.map(f => f.path);
        expect(paths).toEqual(
            expect.arrayContaining([
                'onnx/duration_predictor.onnx',
                'onnx/text_encoder.onnx',
                'onnx/vector_estimator.onnx',
                'onnx/vocoder.onnx',
                'onnx/tts.json',
                'onnx/unicode_indexer.json',
                'LICENSE',
                ...VOICES.map(styleFile),
            ])
        );
    });

    it('is downloaded from its pinned revision', () => {
        expect(fileUrl(READING_VOICE_MODEL, READING_VOICE_MODEL.files[0])).toBe(
            'https://huggingface.co/Supertone/supertonic-3/resolve/3cadd1ee6394adea1bd021217a0e650ede09a323/onnx/duration_predictor.onnx'
        );
    });
});
