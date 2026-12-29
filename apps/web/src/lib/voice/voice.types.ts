/** What the Local Service says about voice input (apps/api/src/voice/service.ts). */
export type VoiceModelState = 'not_installed' | 'downloading' | 'failed' | 'installed';
export type VoiceDownloadError = 'connection' | 'no_space' | 'corrupt' | 'failed';

export interface VoiceSpeed {
    seconds: number;
    rating: 'good' | 'fair' | 'slow';
}

export interface VoiceStatus {
    state: VoiceModelState;
    model: {
        name: string;
        downloadBytes: number;
        memoryBytes: number;
        suggestedMemoryBytes: number;
        requiredDiskBytes: number;
    };
    device: {
        totalMemoryBytes: number;
        freeDiskBytes: number;
        processors: number;
        enoughDisk: boolean;
        weak: boolean;
    };
    receivedBytes: number;
    error: VoiceDownloadError | null;
    speed: VoiceSpeed | null;
}

export interface VoiceApi {
    status(): Promise<VoiceStatus>;
    startDownload(): Promise<VoiceStatus>;
    cancelDownload(): Promise<VoiceStatus>;
    deleteModel(): Promise<VoiceStatus>;
    speedTest(): Promise<VoiceSpeed>;
    /** `pcm`: 16 kHz mono 16-bit. `heard` is false when there was nothing to write down. */
    transcribe(pcm: ArrayBuffer, signal: AbortSignal): Promise<{ text: string; heard: boolean }>;
}
