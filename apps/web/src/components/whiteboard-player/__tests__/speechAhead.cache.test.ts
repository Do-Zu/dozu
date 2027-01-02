import { describe, expect, it } from 'vitest';
import { createSpeechCache } from '@/lib/reading-voice/speechCache';
import { SpeechError, type Clip, type ReadingApi, type SpeechReply, type SpeechRequest } from '@/lib/reading-voice/reading.types';
import { initialState, makeTimeline, reduce, type Action, type PlayerState, type Timeline } from '../engine';
import type { Question } from '../questions';
import { speechAhead } from '../speechAhead';
import type { Session } from '../types';

/**
 * The reading voice's cache, asked for what `speechAhead` says at each state the player goes through, as the player does: the
 * sentence that is waited for is never stopped by what is wanted next, and what was made ahead is the very text that is then told.
 */

const silence = (): ArrayBuffer => {
    const bytes = 2 * 24000;
    const out = new ArrayBuffer(44 + bytes);
    const v = new DataView(out);
    const put = (at: number, s: string) => Array.from(s).forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
    put(0, 'RIFF');
    v.setUint32(4, 36 + bytes, true);
    put(8, 'WAVE');
    put(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, 24000, true);
    v.setUint32(28, 48000, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    put(36, 'data');
    v.setUint32(40, bytes, true);
    return out;
};

interface Call {
    request: SpeechRequest;
    signal: AbortSignal;
    reply: () => void;
}

const service = () => {
    const calls: Call[] = [];
    const api: Pick<ReadingApi, 'speech'> = {
        speech: (request, signal) =>
            new Promise<SpeechReply>((resolve, reject) => {
                calls.push({ request, signal, reply: () => resolve({ wav: silence(), weights: request.text.split(/\s+/).map(() => 1) }) });
                signal.addEventListener('abort', () => reject(new SpeechError('cancelled', 'Cancelled')));
            }),
    };
    return { api, calls };
};

const place = (id: string, name: string) => ({ type: 'place' as const, id, shape: 'box', icon: '', name });
const sentence = (say: string, moves: Session['steps'][number]['sentences'][number]['moves'] = []) => ({ say, source: 'added' as const, at: '', moves });
const session: Session = {
    title: 'Test',
    steps: [
        { name: 'One', sentences: [sentence('alpha one', [place('a', 'Alpha')]), sentence('beta two', [place('b', 'Beta'), place('c', 'Gamma')])] },
        { name: 'Two', sentences: [sentence('delta three', [place('d', 'Delta')])] },
    ],
};
const parts = (...ids: string[]) => ids.map((id) => ({ id, name: id }));
const q1: Question = { ask: 'Which one now', answer: 'b', why: 'Because beta is so', help: { step: 1, sentence: 1 }, parts: parts('a', 'b', 'c') };
const tl: Timeline = makeTimeline(session, false, [q1, undefined]);
const run = (actions: Action[], from: PlayerState = initialState()): PlayerState => actions.reduce((s, a) => reduce(tl, s, a), from);

const setup = () => {
    const { api, calls } = service();
    const cache = createSpeechCache({
        api,
        language: () => 'en',
        voice: () => 'F1',
        make: (reply): Clip => ({ seconds: 1, weights: reply.weights, open: () => { throw new Error('not played here'); }, release: () => undefined }),
    });
    /** What the player does at a state: the hook wants what `speechAhead` says, then the source needs the text it tells. */
    const at = (state: PlayerState) => {
        const ahead = speechAhead(tl, state);
        cache.want(ahead.now, ahead.next);
        return ahead.now !== undefined ? cache.need(ahead.now) : undefined;
    };
    const of = (text: string) => calls.filter((c) => c.request.text === text);
    return { cache, calls, at, of };
};

describe('the reading voice follows the question', () => {
    it('makes the reason while the question waits, and the reason that is then told is that very request', async () => {
        const { at, of, calls } = setup();
        const told = run([{ type: 'finish' }, { type: 'finish' }], run([{ type: 'start' }]));
        const asking = at(told); // the question, told now
        expect(of('Which one now')).toHaveLength(1);
        of('Which one now')[0].reply();
        await asking;
        // the reason is made ahead, one at a time
        expect(of('Because beta is so')).toHaveLength(1);
        const waits = run([{ type: 'finish' }], told);
        at(waits);
        expect(of('Because beta is so')[0].signal.aborted).toBe(false);
        // a right tap: the reason is needed now
        const right = run([{ type: 'tap', id: 'b' }], waits);
        const reason = at(right);
        expect(of('Because beta is so')).toHaveLength(1);
        expect(of('Because beta is so')[0].signal.aborted).toBe(false);
        of('Because beta is so')[0].reply();
        await expect(reason).resolves.toMatchObject({ seconds: 1 });
        expect(calls.every((c) => !c.signal.aborted || c.request.text === 'alpha one')).toBe(true);
    });

    it('a wrong tap tells the sentence that helps, which was made ahead or is asked for now, and is never asked for twice', async () => {
        const { at, of } = setup();
        const told = run([{ type: 'finish' }, { type: 'finish' }], run([{ type: 'start' }]));
        const first = at(run([{ type: 'start' }])); // the first sentence, which is also the help
        of('alpha one')[0].reply();
        await first;
        const asking = at(told);
        of('Which one now')[0].reply();
        await asking;
        const missed = run([{ type: 'tap', id: 'c' }], run([{ type: 'finish' }], told));
        const help = at(missed);
        await expect(help).resolves.toMatchObject({ seconds: 1 });
        expect(of('alpha one')).toHaveLength(1);
    });

    it('a pause and a resume while the sentence is waited for change nothing that is made', async () => {
        const { at, of } = setup();
        const told = run([{ type: 'finish' }, { type: 'finish' }], run([{ type: 'start' }]));
        const asking = at(told);
        const paused = run([{ type: 'pause' }], told);
        at(paused);
        at(run([{ type: 'resume' }], paused));
        expect(of('Which one now')).toHaveLength(1);
        expect(of('Which one now')[0].signal.aborted).toBe(false);
        of('Which one now')[0].reply();
        await expect(asking).resolves.toBeDefined();
    });

    it('skipping the question with Next stops the reason that was being made and makes the next step', async () => {
        const { at, of } = setup();
        const told = run([{ type: 'finish' }, { type: 'finish' }], run([{ type: 'start' }]));
        const asking = at(told);
        of('Which one now')[0].reply();
        await asking;
        const waits = run([{ type: 'finish' }], told);
        at(waits);
        expect(of('Because beta is so')).toHaveLength(1);
        const next = run([{ type: 'next' }], waits);
        const sentenceTold = at(next);
        expect(of('Because beta is so')[0].signal.aborted).toBe(true);
        expect(of('delta three')).toHaveLength(1);
        of('delta three')[0].reply();
        await expect(sentenceTold).resolves.toBeDefined();
    });
});
