import { Request, Response } from 'express';
import { BadRequest, CodedError } from '@/core/error';
import { SuccessResponse } from '@/core/success';
import { voiceService } from '@/voice';
import { VoiceError } from '@/voice/service';
import { TranscriberError } from '@/voice/transcriber';

const STATUS = { voice_not_installed: 409, voice_no_space: 409, voice_bad_audio: 400, load_failed: 503, failed: 503, cancelled: 409 } as const;

/** Voice errors keep their code, in the `errorCode` the web client branches on. */
async function answer<T>(res: Response, work: () => Promise<T>): Promise<void> {
    try {
        const data = await work();
        SuccessResponse.ok(res, data);
    } catch (error) {
        if (error instanceof VoiceError) throw new CodedError(error.message, STATUS[error.code], error.code);
        if (error instanceof TranscriberError) throw new CodedError(error.message, STATUS[error.code], `voice_${error.code}`);
        throw error;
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

export const getVoiceStatus = (_req: Request, res: Response) => answer(res, () => voiceService.status());
export const startVoiceDownload = (_req: Request, res: Response) => answer(res, () => voiceService.startDownload());
export const cancelVoiceDownload = (_req: Request, res: Response) => answer(res, () => voiceService.cancelDownload());
export const deleteVoiceModel = (_req: Request, res: Response) => answer(res, () => voiceService.deleteModel());
export const testVoiceSpeed = (_req: Request, res: Response) => answer(res, () => voiceService.speedTest(cancelWhenClientLeaves(res)));

/** The body is the recording itself: 16 kHz mono 16-bit PCM, `application/octet-stream`. */
export const transcribeVoice = (req: Request, res: Response) => {
    const signal = cancelWhenClientLeaves(res);
    return answer(res, () => {
        if (!Buffer.isBuffer(req.body)) throw new BadRequest('The body must be audio sent as application/octet-stream');
        return voiceService.transcribe(req.body, signal);
    });
};
