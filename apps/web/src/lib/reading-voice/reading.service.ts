import { deleteRequest, getRequest, postRequest } from '@/api/api';
import { launchTokenHeaders } from '@/lib/desktop-target';
import { SpeechError, type ReadingApi, type ReadingSpeed, type ReadingStatus } from './reading.types';

const BASE = '/v1/reading-voice';

async function data<T>(work: Promise<{ status: string; message: string; data: T }>): Promise<T> {
    const response = await work;
    if (response.status !== 'success') throw new Error(response.message);
    return response.data;
}

/** The error codes of the Local Service that say more than "it failed". */
const failureOf = (code: unknown): SpeechError['failure'] => (code === 'reading_voice_not_installed' ? 'not_installed' : code === 'reading_voice_cancelled' ? 'cancelled' : 'failed');

export const readingService: ReadingApi = {
    status: () => data(getRequest<null, ReadingStatus>(`${BASE}/status`)),
    startDownload: () => data(postRequest<null, ReadingStatus>(`${BASE}/download`, null)),
    cancelDownload: () => data(deleteRequest(`${BASE}/download`)) as Promise<ReadingStatus>,
    deleteModel: () => data(deleteRequest(`${BASE}/model`)) as Promise<ReadingStatus>,
    speedTest: () => data(postRequest<null, ReadingSpeed>(`${BASE}/speed-test`, null)),
    async load() {
        try {
            await postRequest<null, ReadingStatus>(`${BASE}/load`, null);
        } catch {
            // the model is loaded by the first sentence anyway
        }
    },
    async speech(request, signal) {
        // the sound is the body, so this goes by fetch. The Desktop build replaces the `process.env` expression
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_STREAM_SSE_URL}/api${BASE}/speech`, {
            method: 'POST',
            headers: {
                // eslint-disable-next-line @typescript-eslint/naming-convention
                'Content-Type': 'application/json',
                ...launchTokenHeaders(),
            },
            body: JSON.stringify(request),
            signal,
        });
        if (!response.ok) {
            const body = (await response.json().catch(() => ({}))) as { errorCode?: string };
            throw new SpeechError(failureOf(body.errorCode), `Request failed (${response.status})`);
        }
        const weights = (response.headers.get('X-Speech-Weights') ?? '')
            .split(',')
            .map((n) => Number.parseInt(n, 10))
            .filter((n) => Number.isFinite(n));
        return { wav: await response.arrayBuffer(), weights };
    },
};
