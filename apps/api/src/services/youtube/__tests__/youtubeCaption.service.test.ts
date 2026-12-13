import { createYoutubeCaptionService, CaptionSources } from '../youtubeCaption.service';

const VIDEO = 'https://www.youtube.com/watch?v=abcdefghijk';

const track = (language_code: string, kind?: string) => ({
    language_code,
    kind,
    base_url: `https://www.youtube.com/api/timedtext?lang=${language_code}${kind ? '&kind=asr' : ''}`,
});

const json3 = (events: unknown[]) => JSON.stringify({ events });
const cue = (tStartMs: number, dDurationMs: number, text: string) => ({
    tStartMs,
    dDurationMs,
    segs: [{ utf8: text }],
});

const info = (tracks: unknown[], status = 'OK', reason?: string) => ({
    basic_info: { title: 'A talk', duration: 90 },
    playability_status: { status, reason },
    captions: { caption_tracks: tracks },
});

/** A fake YouTube: what each client knows about the video, and the body served for a caption URL. */
function youtube(o: {
    clients?: Record<string, unknown>;
    tracks?: unknown[];
    body?: (url: URL) => { status?: number; text: string };
}) {
    const asked: string[] = [];
    const fetched: URL[] = [];
    const sources: CaptionSources = {
        clients: ['IOS', 'ANDROID'],
        getInfo: async (_videoId, client) => {
            asked.push(client);
            const answer = o.clients ? o.clients[client] : info(o.tracks ?? [track('en')]);
            if (answer instanceof Error) throw answer;
            return answer as never;
        },
        fetch: async url => {
            const u = new URL(url);
            fetched.push(u);
            const r = o.body ? o.body(u) : { text: json3([cue(1000, 2000, 'hello')]) };
            return new Response(r.text, { status: r.status ?? 200 });
        },
    };
    return { service: createYoutubeCaptionService(sources), asked, fetched };
}

describe('youtube captions', () => {
    it('returns the caption lines with their times, the title and the duration', async () => {
        const { service, fetched } = youtube({
            body: () => ({
                text: json3([
                    { tStartMs: 0, dDurationMs: 500 }, // a window event without text
                    cue(1000, 2000, 'first\nline'),
                    cue(3000, 1500, '\n'), // the newline events of auto captions
                    cue(4000, 1000, ' second '),
                ]),
            }),
        });

        const result = await service.getTranscript({ url: VIDEO });

        expect(result.metadata).toEqual({ title: 'A talk', duration: 90 });
        expect(result.segments).toEqual([
            { text: 'first line', startMs: 1000, endMs: 3000, startSecond: 1, endSecond: 3, duration: 2 },
            { text: 'second', startMs: 4000, endMs: 5000, startSecond: 4, endSecond: 5, duration: 1 },
        ]);
        expect(fetched[0].searchParams.get('fmt')).toBe('json3');
    });

    it('ends a line where the next one starts when auto captions overlap', async () => {
        const { service } = youtube({ body: () => ({ text: json3([cue(0, 5000, 'a'), cue(2000, 5000, 'b')]) }) });

        const { segments } = await service.getTranscript({ url: VIDEO });

        expect(segments.map(s => [s.startSecond, s.endSecond])).toEqual([
            [0, 2],
            [2, 7],
        ]);
    });

    it.each([
        ['the spoken language, written by a person', [track('ar'), track('vi'), track('vi', 'asr')], undefined, 'vi:'],
        ['the auto captions when nobody wrote that language', [track('ar'), track('en', 'asr')], undefined, 'en:asr'],
        ['the language asked for', [track('en'), track('en', 'asr'), track('vi')], 'vi', 'vi:'],
        ['a regional variant of the language asked for', [track('ar'), track('pt-BR')], 'pt', 'pt-BR:'],
        ['English before the first of the list', [track('ar'), track('en')], undefined, 'en:'],
        ['whatever there is', [track('ja')], undefined, 'ja:'],
    ])('picks %s', async (_name, tracks, lang, expected) => {
        const { service, fetched } = youtube({ tracks });

        await service.getTranscript({ url: VIDEO, lang });

        expect(`${fetched[0].searchParams.get('lang')}:${fetched[0].searchParams.get('kind') ?? ''}`).toBe(expected);
    });

    it.each([
        ['the client is refused', new Error('status code 400')],
        ['the client sees no captions', info([])],
        ['the video is hidden from the client', info([], 'LOGIN_REQUIRED')],
    ])('tries the next client when %s', async (_name, first) => {
        const { service, asked } = youtube({ clients: { IOS: first, ANDROID: info([track('en')]) } });

        const { segments } = await service.getTranscript({ url: VIDEO });

        expect(asked).toEqual(['IOS', 'ANDROID']);
        expect(segments).toHaveLength(1);
    });

    it('tries the next client when YouTube serves an empty caption body', async () => {
        let calls = 0;
        const { service, asked } = youtube({
            body: () => ({ text: calls++ === 0 ? '' : json3([cue(0, 1000, 'hi')]) }),
        });

        const { segments } = await service.getTranscript({ url: VIDEO });

        expect(asked).toEqual(['IOS', 'ANDROID']);
        expect(segments[0].text).toBe('hi');
    });

    it('says the video has no captions when no client finds a track', async () => {
        const { service } = youtube({ tracks: [] });

        await expect(service.getTranscript({ url: VIDEO })).rejects.toMatchObject({
            statusCode: 404,
            errorCode: 'youtube_no_captions',
        });
    });

    it('says the video cannot be opened, with the reason YouTube gives', async () => {
        const gone = info([], 'ERROR', 'This video is unavailable');
        const { service } = youtube({ clients: { IOS: gone, ANDROID: gone } });

        await expect(service.getTranscript({ url: VIDEO })).rejects.toMatchObject({
            statusCode: 404,
            errorCode: 'youtube_video_unavailable',
            message: expect.stringContaining('This video is unavailable'),
        });
    });

    it('says the video cannot be opened when youtubei.js throws that it is unavailable', async () => {
        const gone = new Error('This video is unavailable');
        const { service } = youtube({ clients: { IOS: gone, ANDROID: new Error('status code 400') } });

        await expect(service.getTranscript({ url: VIDEO })).rejects.toMatchObject({
            statusCode: 404,
            errorCode: 'youtube_video_unavailable',
        });
    });

    it.each([
        ['every client is refused', { clients: { IOS: new Error('400'), ANDROID: new Error('400') } }],
        ['every caption body is empty', { body: () => ({ text: '' }) }],
        ['the caption download is rate limited', { body: () => ({ status: 429, text: 'Too Many Requests' }) }],
    ])('blames the fetch, not the video, when %s', async (_name, fake) => {
        const { service } = youtube(fake);

        await expect(service.getTranscript({ url: VIDEO })).rejects.toMatchObject({
            statusCode: 502,
            errorCode: 'youtube_fetch_failed',
        });
    });
});
