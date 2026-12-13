import { configureStore } from '@reduxjs/toolkit';
import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getRequest } from '@/api/api';
import reducer, { extractYouTubeTranscript } from '../contentExtractionSlice';

vi.mock('@/api/api', () => ({ getRequest: vi.fn(), postRequest: vi.fn() }));
vi.mock('@/services/topic/topic.service', () => ({ default: {} }));

const request = vi.mocked(getRequest);
const load = async (videoId: string) => {
    const store = configureStore({ reducer });
    await store.dispatch(extractYouTubeTranscript(videoId));
    return store.getState();
};
const failure = (data: object) =>
    new AxiosError('Request failed', 'ERR_BAD_RESPONSE', undefined, undefined, {
        data,
        status: 502,
        statusText: 'Bad Gateway',
        headers: {},
        config: { headers: new AxiosHeaders() },
    });

describe('reading a transcript on the generate page', () => {
    beforeEach(() => {
        request.mockReset();
    });

    it('asks the Local Service route and keeps the text, the lines and the title', async () => {
        request.mockResolvedValue({
            data: {
                segments: [
                    { text: 'first line', startMs: 1000, endMs: 3000, startSecond: 1, endSecond: 3, duration: 2 },
                    { text: 'second', startMs: 4000, endMs: 5000, startSecond: 4, endSecond: 5, duration: 1 },
                ],
                metadata: { title: 'A talk', duration: 90 },
            },
        } as never);

        const state = await load('abcdefghijk');

        expect(request.mock.calls[0][0]).toBe(
            '/youtube/v3/transcript?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dabcdefghijk&videoId=abcdefghijk',
        );
        expect(state.error).toBeNull();
        expect(state.extractedContent).toBe('first line second');
        expect(state.videoInfo).toEqual({ title: 'A talk', duration: 90, videoId: 'abcdefghijk' });
        expect(state.transcriptSegments.map((s) => [s.text, s.startSecond, s.startTime])).toEqual([
            ['first line', 1, 1],
            ['second', 4, 4],
        ]);
    });

    it('shows why YouTube gave no transcript', async () => {
        request.mockRejectedValue(failure({ errorCode: 'youtube_no_captions', message: 'This video has no captions.' }));

        const state = await load('abcdefghijk');

        expect(state.error).toBe('This video has no captions.');
    });

    it('keeps its own wording for any other failure', async () => {
        request.mockRejectedValue(failure({ message: 'Server Error' }));

        const state = await load('abcdefghijk');

        expect(state.error).toMatch(/Failed to fetch transcript/);
    });
});
