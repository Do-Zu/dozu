import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getRequest } from '@/api/api';
import { transcriptErrorMessage } from '../helper/helper';
import { resourceService } from '../services/contentCreation.service';

vi.mock('@/api/api', () => ({ getRequest: vi.fn(), postRequest: vi.fn() }));
vi.mock('@/services/topic/topic.service', () => ({ default: {} }));

const request = vi.mocked(getRequest);
const failure = (data: object) =>
    new AxiosError('Request failed', 'ERR_BAD_RESPONSE', undefined, undefined, {
        data,
        status: 502,
        statusText: 'Bad Gateway',
        headers: {},
        config: { headers: new AxiosHeaders() },
    });

describe('reading a transcript from the home page', () => {
    beforeEach(() => {
        request.mockReset();
    });

    it('asks the Local Service route and keeps the text, the lines and the title', async () => {
        const segments = [
            { text: 'first line', startMs: 1000, endMs: 3000, startSecond: 1, endSecond: 3, duration: 2 },
            { text: 'second', startMs: 4000, endMs: 5000, startSecond: 4, endSecond: 5, duration: 1 },
        ];
        request.mockResolvedValue({ data: { segments, metadata: { title: 'A talk', duration: 90 } } } as never);

        const video = await resourceService.handleGetInfoVideo({
            pastedUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
        });

        expect(request.mock.calls[0][0]).toBe(
            '/youtube/v3/transcript?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dabcdefghijk&videoId=abcdefghijk',
        );
        expect(video.content).toBe('first line second');
        expect(video.segments).toEqual(segments);
        expect(video.videoInfo).toEqual({ title: 'A talk', duration: 90, videoId: 'abcdefghijk' });
    });

    it('shows why YouTube gave no transcript', () => {
        const error = failure({ errorCode: 'youtube_no_captions', message: 'This video has no captions.' });

        expect(transcriptErrorMessage(error)).toBe('This video has no captions.');
    });

    it('keeps its own wording for any other failure', () => {
        expect(transcriptErrorMessage(failure({ message: 'Server Error' }))).toMatch(/Failed to fetch transcript/);
    });
});
