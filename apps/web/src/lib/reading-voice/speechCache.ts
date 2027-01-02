/**
 * The sentences the Local Service has made, kept in memory, and the work of making them: the one that is needed now, and
 * the next ones ahead of time. Nothing is made twice ("Show me again" finds its sentences here), and what nobody needs any
 * more is stopped, so it never holds up the sentence that is. The sound is never written to disk.
 */
import { SpeechError, type Clip, type ReadingApi, type SpeechLanguage, type SpeechReply, type VoiceId } from './reading.types';
import { wavSeconds } from './wav';

/** Enough for "Show me again" on a step of a few sentences, and little memory: a sentence is about 0.5 MB. */
export const CACHE_LIMIT = 40;

export interface SpeechCacheOptions {
    api: Pick<ReadingApi, 'speech'>;
    /** Read when a sentence is asked for, so a voice chosen meanwhile is used from then on. */
    language: () => SpeechLanguage;
    voice: () => VoiceId;
    /** Makes a clip of what the Local Service sent; the browser's own unless a test says otherwise. */
    make: (reply: SpeechReply) => Clip;
    limit?: number;
    /** A sentence the Local Service could not make (a cancelled request is no failure): the voice may be gone, or cannot load. */
    onFailure?: (error: SpeechError) => void;
}

interface Request {
    text: string;
    priority: 'now' | 'ahead';
    abort: AbortController;
    done: Promise<Clip>;
}

export function createSpeechCache({ api, language, voice, make, limit = CACHE_LIMIT, onFailure }: SpeechCacheOptions) {
    const clips = new Map<string, Clip>();
    const requests = new Map<string, Request>();
    const abandoned = new Set<string>();
    // sentences the Local Service failed to make: not asked for again by themselves (a voice that is gone or cannot load would be asked for without end)
    const failed = new Set<string>();
    let nowKey: string | undefined;
    let ahead: string[] = [];
    let closed = false;

    const keyOf = (text: string) => `${language()}|${voice()}|${text}`;

    const wanted = (): Set<string> => new Set([nowKey, ...ahead.map(keyOf)].filter((k): k is string => k !== undefined));

    const evict = () => {
        const keep = wanted();
        Array.from(clips.entries()).forEach(([key, clip]) => {
            if (clips.size <= limit || keep.has(key)) return;
            clips.delete(key);
            clip.release();
        });
    };

    const issue = (text: string, priority: Request['priority']): Request => {
        const key = keyOf(text);
        const abort = new AbortController();
        const done = api
            .speech({ text, language: language(), voice: voice(), priority }, abort.signal)
            .then((reply) => {
                if (abort.signal.aborted || closed) throw new SpeechError('cancelled', 'Cancelled');
                if (wavSeconds(reply.wav) === null) throw new SpeechError('failed', 'The Local Service did not send a sound');
                const clip = make(reply);
                failed.clear();
                clips.set(key, clip);
                evict();
                return clip;
            })
            .catch((error: unknown) => {
                const why = abort.signal.aborted ? new SpeechError('cancelled', 'Cancelled') : error instanceof SpeechError ? error : new SpeechError('failed', 'The sentence could not be made');
                if (why.failure !== 'cancelled' && !closed) {
                    failed.add(key);
                    onFailure?.(why);
                }
                throw why;
            })
            .finally(() => {
                if (requests.get(key)?.abort === abort) requests.delete(key);
                pump();
            });
        // nobody may be waiting for a sentence made ahead: a stopped one is no failure to report
        done.catch(() => undefined);
        const request = { text, priority, abort, done };
        requests.set(key, request);
        return request;
    };

    /** Sentences ahead are made one at a time, so a sentence that is needed never waits behind more than one of them. */
    const pump = () => {
        // nothing is made ahead while the Local Service is failing: one sentence that is needed shows whether it works again
        if (closed || failed.size > 0 || Array.from(requests.values()).some((r) => r.priority === 'ahead')) return;
        const next = ahead.find((text) => {
            const key = keyOf(text);
            return !clips.has(key) && !requests.has(key) && !abandoned.has(key) && !failed.has(key);
        });
        if (next !== undefined) issue(next, 'ahead');
    };

    const dropUnwanted = () => {
        const keep = wanted();
        Array.from(requests.entries()).forEach(([key, request]) => {
            if (keep.has(key)) return;
            requests.delete(key);
            request.abort.abort();
        });
    };

    return {
        /** The clip of a sentence that waits to be told: from memory, from the request that makes it, or from a new one. */
        need(text: string): Promise<Clip> {
            const key = keyOf(text);
            nowKey = key;
            const clip = clips.get(key);
            if (clip) {
                // the clip just used is the last to be forgotten
                clips.delete(key);
                clips.set(key, clip);
                return Promise.resolve(clip);
            }
            // a sentence that failed ahead gets one normal try now that it is needed
            failed.delete(key);
            return (requests.get(key) ?? issue(text, 'now')).done;
        },

        peek: (text: string): Clip | undefined => clips.get(keyOf(text)),

        /** What is needed now and what comes next. Everything else that is being made is stopped. */
        want(now: string | undefined, next: string[]): void {
            if (closed) return;
            nowKey = now === undefined ? undefined : keyOf(now);
            ahead = next;
            dropUnwanted();
            if (now !== undefined && nowKey !== undefined && !clips.has(nowKey) && !requests.has(nowKey) && !abandoned.has(nowKey) && !failed.has(nowKey)) issue(now, 'now');
            pump();
        },

        /** A sentence that was let down: it is no longer made, and not asked for again until the voice is forgiven. */
        abandon(text: string): void {
            const key = keyOf(text);
            abandoned.add(key);
            const request = requests.get(key);
            if (request) {
                requests.delete(key);
                request.abort.abort();
            }
        },

        /** The Learner turned the voice on again, or a new explanation begins. */
        forgive(): void {
            abandoned.clear();
            failed.clear();
        },

        close(): void {
            closed = true;
            requests.forEach((request) => request.abort.abort());
            requests.clear();
            clips.forEach((clip) => clip.release());
            clips.clear();
        },
    };
}

export type SpeechCache = ReturnType<typeof createSpeechCache>;
