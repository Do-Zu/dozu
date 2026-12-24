// Reads a video's captions from YouTube itself: no third-party service, no key. It depends on YouTube's
// undocumented player API (through youtubei.js), which changes without notice. Each "client" YouTube knows
// is treated differently, so they are tried in turn until one hands over caption text.
import { BadRequest, CodedError } from '@/core/error';
import { IYoutubeCaptionSegment, IYoutubeServiceInput, IYoutubeServiceOutput } from '@/types/youtube/youtube.type';
import { extractYoutubeVideoId } from '@/utils/youtube/youtube.util';
import logger from '@/utils/logger';

/**
 * In order of preference. When this was written IOS returned caption text, ANDROID was refused (HTTP 400)
 * and WEB returned empty bodies; the last two stay as fallbacks for when YouTube changes again.
 */
const CLIENTS = ['IOS', 'ANDROID', 'WEB'] as const;
const TIMEOUT_MS = 30000;

interface CaptionTrack {
    base_url: string;
    language_code: string;
    /** 'asr' for captions YouTube generated from the speech. */
    kind?: string;
}

/** The part of youtubei.js's VideoInfo this service reads. */
export interface YoutubeVideoInfo {
    basic_info: { title?: string; duration?: number };
    playability_status?: { status?: string; reason?: string };
    captions?: { caption_tracks?: CaptionTrack[] };
}

export interface CaptionSources {
    clients?: readonly string[];
    getInfo: (videoId: string, client: string) => Promise<YoutubeVideoInfo>;
    fetch: (url: string) => Promise<Response>;
}

interface Json3 {
    events?: { tStartMs?: number; dDurationMs?: number; segs?: { utf8?: string }[] }[];
}

const sameLanguage = (code: string, wanted: string) =>
    code.toLowerCase() === wanted.toLowerCase() || code.toLowerCase().startsWith(`${wanted.toLowerCase()}-`);

/** Manual captions before generated ones: the language asked for, else the spoken one, else English, else any. */
function selectTrack(tracks: CaptionTrack[], lang?: string): CaptionTrack {
    const spoken = tracks.find(t => t.kind === 'asr')?.language_code;
    for (const wanted of [lang, spoken, 'en', 'vi']) {
        if (!wanted) continue;
        const inLanguage = tracks.filter(t => sameLanguage(t.language_code, wanted));
        const found = inLanguage.find(t => t.kind !== 'asr') ?? inLanguage[0];
        if (found) return found;
    }
    return tracks.find(t => t.kind !== 'asr') ?? tracks[0];
}

function toSegments({ events = [] }: Json3): IYoutubeCaptionSegment[] {
    const lines = events
        .map(e => ({
            text: (e.segs ?? [])
                .map(s => s.utf8 ?? '')
                .join('')
                .replace(/\s+/g, ' ')
                .trim(),
            startMs: e.tStartMs ?? 0,
            endMs: (e.tStartMs ?? 0) + (e.dDurationMs ?? 0),
        }))
        .filter(line => line.text);

    return lines.map((line, i) => {
        // generated captions stay on screen while the next line is already being spoken
        const endMs = Math.min(line.endMs, Math.max(line.startMs, lines[i + 1]?.startMs ?? line.endMs));
        return {
            text: line.text,
            startMs: line.startMs,
            endMs,
            startSecond: line.startMs / 1000,
            endSecond: endMs / 1000,
            duration: (endMs - line.startMs) / 1000,
        };
    });
}

export function createYoutubeCaptionService(sources: CaptionSources) {
    async function download(track: CaptionTrack): Promise<IYoutubeCaptionSegment[]> {
        const url = new URL(track.base_url);
        url.searchParams.set('fmt', 'json3');
        const response = await sources.fetch(url.toString());
        if (!response.ok) throw new Error(`caption download: HTTP ${response.status}`);
        const body = await response.text();
        const segments = body ? toSegments(JSON.parse(body) as Json3) : [];
        if (segments.length === 0) throw new Error('caption download: empty body');
        return segments;
    }

    async function getTranscript({ url, lang }: IYoutubeServiceInput): Promise<IYoutubeServiceOutput> {
        const videoId = extractYoutubeVideoId(url);
        if (!videoId) throw new BadRequest('Not a YouTube video link');

        const failures: string[] = [];
        let unavailableReason: string | undefined;
        let sawVideoWithoutCaptions = false;
        let sawTrack = false;

        for (const client of sources.clients ?? CLIENTS) {
            try {
                const info = await sources.getInfo(videoId, client);
                const tracks = info.captions?.caption_tracks ?? [];
                if (tracks.length === 0) {
                    const { status, reason } = info.playability_status ?? {};
                    if (status && status !== 'OK') unavailableReason = reason ?? status;
                    else sawVideoWithoutCaptions = true;
                    failures.push(`${client}: no caption tracks (${status ?? 'no status'})`);
                    continue;
                }
                sawTrack = true;
                return {
                    segments: await download(selectTrack(tracks, lang)),
                    metadata: { title: info.basic_info.title ?? '', duration: info.basic_info.duration ?? 0 },
                };
            } catch (error) {
                const { message } = error as Error;
                // youtubei.js throws this, instead of returning a status, for a removed or unknown video
                if (/video is unavailable/i.test(message)) unavailableReason = message;
                failures.push(`${client}: ${message}`);
            }
        }

        logger.warn(`YouTube captions for ${videoId} not fetched. ${failures.join('; ')}`);
        if (!sawTrack && sawVideoWithoutCaptions) {
            throw new CodedError('This video has no captions.', 404, 'youtube_no_captions');
        }
        if (!sawTrack && unavailableReason) {
            throw new CodedError(
                `YouTube will not open this video: ${unavailableReason}`,
                404,
                'youtube_video_unavailable'
            );
        }
        throw new CodedError(
            'Could not get the captions from YouTube. Check your connection and try again later.',
            502,
            'youtube_fetch_failed'
        );
    }

    return { getTranscript };
}

type Innertube = {
    getBasicInfo: (videoId: string, options: { client: string }) => Promise<YoutubeVideoInfo>;
};
type Youtubei = {
    Innertube: { create: (options: { retrieve_player: boolean }) => Promise<Innertube> };
    Log: { setLevel: (level: number) => void; Level: { ERROR: number } };
};
const { loadYoutubei } = require('./youtubei.loader.cjs') as { loadYoutubei: () => Promise<Youtubei> };

let session: Promise<Innertube> | null = null;

/** One YouTube session for the process, made on first use; a failed start is retried by the next request. */
function innertube(): Promise<Innertube> {
    session ??= loadYoutubei()
        .then(({ Innertube, Log }) => {
            Log.setLevel(Log.Level.ERROR);
            // the player script is only needed to decipher media URLs, which captions do not use
            return Innertube.create({ retrieve_player: false });
        })
        .catch(error => {
            session = null;
            throw error;
        });
    return session;
}

export const youtubeCaptionService = createYoutubeCaptionService({
    getInfo: async (videoId, client) => (await innertube()).getBasicInfo(videoId, { client }),
    fetch: url => fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) }),
});
