/** The microphone, in the browser: records until stopped and hands back 16 kHz PCM. */
import { levelOf, toPcm16, VOICE_SAMPLE_RATE } from './audio.utils';

export class MicrophoneError extends Error {
    constructor(public readonly code: 'denied' | 'none' | 'failed') {
        super(`Microphone: ${code}`);
        this.name = 'MicrophoneError';
    }
}

export interface Recording {
    /** Ends the recording and returns it. The microphone is let go. */
    stop(): Promise<ArrayBuffer>;
    /** Ends the recording and keeps nothing. */
    cancel(): void;
}

export interface Recorder {
    /** `onLevel` is called about ten times a second with how loud the last moment was. Throws a MicrophoneError. */
    start(onLevel: (level: number) => void): Promise<Recording>;
}

const errorOf = (error: unknown): MicrophoneError => {
    const name = (error as { name?: string }).name;
    if (name === 'NotAllowedError' || name === 'SecurityError') return new MicrophoneError('denied');
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return new MicrophoneError('none');
    return new MicrophoneError('failed');
};

async function decode(blob: Blob): Promise<ArrayBuffer> {
    if (blob.size === 0) return new ArrayBuffer(0);
    // decodeAudioData resamples to the context's rate
    const context = new OfflineAudioContext(1, 1, VOICE_SAMPLE_RATE);
    const audio = await context.decodeAudioData(await blob.arrayBuffer());
    return toPcm16(Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i)));
}

export const browserRecorder: Recorder = {
    async start(onLevel) {
        let stream: MediaStream;
        try {
            if (!navigator.mediaDevices?.getUserMedia) throw { name: 'NotFoundError' };
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (error) {
            throw errorOf(error);
        }
        let context: AudioContext | undefined;
        let timer: ReturnType<typeof setInterval> | undefined;
        const release = () => {
            clearInterval(timer);
            stream.getTracks().forEach((track) => track.stop());
            void context?.close().catch(() => undefined);
            context = undefined;
        };
        try {
            const chunks: Blob[] = [];
            const media = new MediaRecorder(stream);
            media.ondataavailable = (event) => chunks.push(event.data);
            context = new AudioContext();
            void context.resume();
            const analyser = context.createAnalyser();
            analyser.fftSize = 2048;
            context.createMediaStreamSource(stream).connect(analyser);
            const samples = new Float32Array(analyser.fftSize);
            timer = setInterval(() => {
                analyser.getFloatTimeDomainData(samples);
                onLevel(levelOf(samples));
            }, 100);
            media.start(1000);

            return {
                async stop() {
                    await new Promise<void>((resolve) => {
                        if (media.state === 'inactive') return resolve();
                        media.onstop = () => resolve();
                        media.stop();
                    });
                    release();
                    return decode(new Blob(chunks, { type: media.mimeType }));
                },
                cancel() {
                    if (media.state !== 'inactive') media.stop();
                    release();
                },
            };
        } catch (error) {
            release();
            throw errorOf(error);
        }
    },
};
