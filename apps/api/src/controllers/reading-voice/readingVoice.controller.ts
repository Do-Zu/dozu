import { Request, Response } from 'express';
import { CodedError } from '@/core/error';
import { SuccessResponse } from '@/core/success';
import { readingVoiceService } from '@/reading-voice';
import { ReadingVoiceError } from '@/reading-voice/service';
import { SpeakerError } from '@/reading-voice/speaker';

const STATUS = {
    reading_voice_not_installed: 409,
    reading_voice_no_space: 409,
    reading_voice_bad_request: 400,
    load_failed: 503,
    failed: 503,
    cancelled: 409,
} as const;

/** The error codes the web client branches on. Neither the message nor the code ever holds the text. */
function coded(error: unknown): unknown {
    if (error instanceof ReadingVoiceError) return new CodedError(error.message, STATUS[error.code], error.code);
    if (error instanceof SpeakerError) return new CodedError(error.message, STATUS[error.code], `reading_voice_${error.code}`);
    return error;
}

async function answer<T>(res: Response, work: () => Promise<T>, gone?: AbortSignal): Promise<void> {
    try {
        SuccessResponse.ok(res, await work());
    } catch (error) {
        // the caller left (Next, mute, close): there is nobody to answer, and that is no error to log
        if (gone?.aborted) return;
        throw coded(error);
    }
}

/** Stops the work when the browser closes the connection before the reply was sent. */
function cancelWhenClientLeaves(res: Response): AbortSignal {
    const gone = new AbortController();
    res.on('close', () => {
        if (!res.writableFinished) gone.abort();
    });
    return gone.signal;
}

export const getReadingVoiceStatus = (_req: Request, res: Response) => answer(res, () => readingVoiceService.status());
export const startReadingVoiceDownload = (_req: Request, res: Response) => answer(res, () => readingVoiceService.startDownload());
export const cancelReadingVoiceDownload = (_req: Request, res: Response) => answer(res, () => readingVoiceService.cancelDownload());
export const deleteReadingVoiceModel = (_req: Request, res: Response) => answer(res, () => readingVoiceService.deleteModel());
export const testReadingVoiceSpeed = (_req: Request, res: Response) => {
    const gone = cancelWhenClientLeaves(res);
    return answer(res, () => readingVoiceService.speedTest(gone), gone);
};
export const loadReadingVoice = (_req: Request, res: Response) => answer(res, () => readingVoiceService.load());

/**
 * The body is JSON: `{ text, language: 'en' | 'vi', voice: 'F1' | 'F2' | 'M1' | 'M2', priority?: 'now' | 'ahead' }`. The
 * reply is the sound itself, `audio/wav`; `X-Speech-Weights` has the weight of each word of the text.
 */
export const speakReadingVoice = async (req: Request, res: Response) => {
    const signal = cancelWhenClientLeaves(res);
    let speech;
    try {
        speech = await readingVoiceService.speak(req.body, signal);
    } catch (error) {
        // the caller left (Next, mute, close): there is nobody to answer, and that is no error to log
        if (signal.aborted) return;
        throw coded(error);
    }
    res.status(200)
        .set({
            'Content-Type': 'audio/wav',
            'Content-Length': String(speech.wav.length),
            'X-Speech-Weights': speech.weights.join(','),
            // a page on another origin (the web dev server) may only read the headers that are named here
            'Access-Control-Expose-Headers': 'X-Speech-Weights',
            'Cache-Control': 'no-store',
        })
        .end(speech.wav);
};
