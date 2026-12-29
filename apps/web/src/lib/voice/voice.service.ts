import { deleteRequest, getRequest, postRequest } from '@/api/api';
import { launchTokenHeaders } from '@/lib/desktop-target';
import type { VoiceApi, VoiceSpeed, VoiceStatus } from './voice.types';

const BASE = '/v1/voice';

async function data<T>(work: Promise<{ status: string; message: string; data: T }>): Promise<T> {
    const response = await work;
    if (response.status !== 'success') throw new Error(response.message);
    return response.data;
}

export const voiceService: VoiceApi = {
    status: () => data(getRequest<null, VoiceStatus>(`${BASE}/status`)),
    startDownload: () => data(postRequest<null, VoiceStatus>(`${BASE}/download`, null)),
    cancelDownload: () => data(deleteRequest(`${BASE}/download`)) as Promise<VoiceStatus>,
    deleteModel: () => data(deleteRequest(`${BASE}/model`)) as Promise<VoiceStatus>,
    speedTest: () => data(postRequest<null, VoiceSpeed>(`${BASE}/speed-test`, null)),
    async transcribe(pcm, signal) {
        // the recording is the body, so this goes by fetch. The Desktop build replaces the `process.env` expression
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_STREAM_SSE_URL}/api${BASE}/transcriptions`, {
            method: 'POST',
            headers: {
                // eslint-disable-next-line @typescript-eslint/naming-convention
                'Content-Type': 'application/octet-stream',
                ...launchTokenHeaders(),
            },
            body: pcm,
            signal,
        });
        if (!response.ok) throw new Error(`Request failed (${response.status})`);
        const body = (await response.json()) as { data: { text: string; heard: boolean } };
        return body.data;
    },
};
