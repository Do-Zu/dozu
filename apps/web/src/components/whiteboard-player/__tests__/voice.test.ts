import { afterEach, describe, expect, it, vi } from 'vitest';
import { MUTE_KEY, VOICE_WAIT_MS, noVoiceNote, pickVoice, readMuted, voiceKey, watchVoices, writeMuted, type Synth, type VoiceChoice, type VoiceInfo } from '../voice';

const voice = (name: string, lang: string, extra: Partial<VoiceInfo> = {}): VoiceInfo => ({ name, lang, localService: true, default: false, ...extra });

describe('choosing the voice', () => {
    it('takes a local voice of the language of the session', () => {
        const zira = voice('Zira', 'en-US');
        expect(pickVoice([voice('Hoai My', 'vi-VN'), zira], 'en')).toBe(zira);
    });

    it('compares the primary language only, with a dash or an underscore', () => {
        const a = voice('A', 'en_GB');
        const b = voice('B', 'EN-us');
        expect(pickVoice([a], 'en')).toBe(a);
        expect(pickVoice([b], 'en')).toBe(b);
        expect(pickVoice([voice('V', 'vi_VN')], 'vi')?.name).toBe('V');
        expect(pickVoice([voice('Bad', 'ensemble')], 'en')).toBeUndefined();
        expect(pickVoice([voice('C', 'en-US')], 'EN-gb')?.name).toBe('C');
    });

    it('never takes a voice that sends the text to a server', () => {
        expect(pickVoice([voice('Cloud', 'en-US', { localService: false })], 'en')).toBeUndefined();
        const local = voice('Local', 'en-US');
        expect(pickVoice([voice('Cloud', 'en-US', { localService: false, default: true }), local], 'en')).toBe(local);
    });

    it('prefers the voice Windows uses by default', () => {
        const first = voice('First', 'en-US');
        const chosen = voice('Chosen', 'en-GB', { default: true });
        expect(pickVoice([first, chosen], 'en')).toBe(chosen);
        expect(pickVoice([first, voice('Second', 'en-US')], 'en')).toBe(first);
    });

    it('never falls back to another language', () => {
        const english = [voice('David', 'en-US', { default: true }), voice('Zira', 'en-US')];
        expect(pickVoice(english, 'vi')).toBeUndefined();
        expect(pickVoice([], 'vi')).toBeUndefined();
        expect(pickVoice(english, '')).toBeUndefined();
    });

    it('ignores a voice that has no language', () => {
        expect(pickVoice([voice('Odd', '')], 'en')).toBeUndefined();
    });
});

/** A `speechSynthesis` whose list of voices changes when the test says so. */
const fakeSynth = (first: VoiceInfo[] = []) => {
    let list = first;
    const listeners = new Set<() => void>();
    const synth: Synth = {
        getVoices: () => list,
        addEventListener: (_type, l) => void listeners.add(l),
        removeEventListener: (_type, l) => void listeners.delete(l),
    };
    return {
        synth,
        listeners,
        /** The list changes and `voiceschanged` fires. */
        load: (voices: VoiceInfo[]) => {
            list = voices;
            Array.from(listeners).forEach((l) => l());
        },
    };
};

describe('watching the voices', () => {
    afterEach(() => vi.useRealTimers());

    const watch = (synth: Synth | undefined, lang = 'en') => {
        const seen: VoiceChoice[] = [];
        const watching = watchVoices(synth, lang, (c) => seen.push(c));
        return { seen, watching };
    };

    it('has no voice at all without speech synthesis, and says so at once', () => {
        expect(watch(undefined).seen).toEqual([{ status: 'none' }]);
    });

    it('takes a voice that is already there', () => {
        const zira = voice('Zira', 'en-US');
        const { seen, watching } = watch(fakeSynth([zira]).synth);
        expect(seen).toEqual([{ status: 'ready', voice: zira }]);
        watching.stop();
    });

    it('waits for the list, which is empty at first and may be announced empty once', () => {
        vi.useFakeTimers();
        const fake = fakeSynth();
        const zira = voice('Zira', 'en-US');
        const { seen, watching } = watch(fake.synth);
        expect(seen).toEqual([{ status: 'loading' }]);
        fake.load([]);
        vi.advanceTimersByTime(VOICE_WAIT_MS - 100);
        expect(seen).toEqual([{ status: 'loading' }]);
        fake.load([zira]);
        expect(seen).toEqual([{ status: 'loading' }, { status: 'ready', voice: zira }]);
        vi.advanceTimersByTime(VOICE_WAIT_MS * 2);
        expect(seen).toHaveLength(2);
        watching.stop();
    });

    it('says there is none only after the wait, never sooner', () => {
        vi.useFakeTimers();
        const { seen, watching } = watch(fakeSynth([voice('David', 'en-US')]).synth, 'vi');
        vi.advanceTimersByTime(VOICE_WAIT_MS - 1);
        expect(seen).toEqual([{ status: 'loading' }]);
        vi.advanceTimersByTime(1);
        expect(seen).toEqual([{ status: 'loading' }, { status: 'none' }]);
        watching.stop();
    });

    it('takes a voice that shows up after the wait, and drops one that goes away', () => {
        vi.useFakeTimers();
        const fake = fakeSynth();
        const zira = voice('Zira', 'en-US');
        const { seen, watching } = watch(fake.synth);
        vi.advanceTimersByTime(VOICE_WAIT_MS);
        expect(seen.at(-1)).toEqual({ status: 'none' });
        fake.load([zira]);
        expect(seen.at(-1)).toEqual({ status: 'ready', voice: zira });
        fake.load([]);
        expect(seen.at(-1)).toEqual({ status: 'none' });
        watching.stop();
    });

    it('does not repeat itself when the list changes without a change for this language', () => {
        vi.useFakeTimers();
        const fake = fakeSynth([voice('Zira', 'en-US')]);
        const { seen, watching } = watch(fake.synth);
        fake.load([fake.synth.getVoices()[0]]);
        fake.load([fake.synth.getVoices()[0], voice('Hoai My', 'vi-VN')]);
        expect(seen).toHaveLength(1);
        watching.stop();
    });

    it('does not restart anything when the list comes again with new objects for the same voice', () => {
        vi.useFakeTimers();
        const fake = fakeSynth([voice('Zira', 'en-US', { voiceURI: 'zira' })]);
        const { seen, watching } = watch(fake.synth);
        fake.load([voice('Zira', 'en-US', { voiceURI: 'zira' })]);
        fake.load([voice('Hoai My', 'vi-VN'), voice('Zira', 'en-US', { voiceURI: 'zira' })]);
        expect(seen).toHaveLength(1);
        // without a voiceURI, the name and the language tell it
        const plain = fakeSynth([voice('David', 'en-US')]);
        const other = watch(plain.synth);
        plain.load([voice('David', 'en-US')]);
        expect(other.seen).toHaveLength(1);
        watching.stop();
        other.watching.stop();
    });

    it('does tell when the voice is another one', () => {
        vi.useFakeTimers();
        const fake = fakeSynth([voice('Zira', 'en-US', { voiceURI: 'zira' })]);
        const { seen, watching } = watch(fake.synth);
        fake.load([voice('Mark', 'en-US', { voiceURI: 'mark' })]);
        expect(seen.map((c) => (c.status === 'ready' ? c.voice.name : c.status))).toEqual(['Zira', 'Mark']);
        watching.stop();
    });

    it('knows a voice by its voiceURI, or by its name and language', () => {
        expect(voiceKey(voice('A', 'en-US', { voiceURI: 'x' }))).toBe(voiceKey(voice('B', 'en-GB', { voiceURI: 'x' })));
        expect(voiceKey(voice('A', 'en-US'))).toBe(voiceKey(voice('A', 'en-US')));
        expect(voiceKey(voice('A', 'en-US'))).not.toBe(voiceKey(voice('A', 'en-GB')));
    });

    it('stops listening and waiting when stopped', () => {
        vi.useFakeTimers();
        const fake = fakeSynth();
        const { seen, watching } = watch(fake.synth);
        watching.stop();
        expect(fake.listeners.size).toBe(0);
        vi.advanceTimersByTime(VOICE_WAIT_MS * 2);
        fake.load([voice('Zira', 'en-US')]);
        expect(seen).toEqual([{ status: 'loading' }]);
    });
});

describe('remembering the mute', () => {
    const storage = (initial: Record<string, string> = {}) => {
        const data = { ...initial };
        return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v), removeItem: (k: string) => void delete data[k] };
    };

    it('starts with the voice on', () => {
        expect(readMuted(storage())).toBe(false);
        expect(readMuted(undefined)).toBe(false);
    });

    it('remembers the choice for next time', () => {
        const s = storage();
        writeMuted(s, true);
        expect(readMuted(s)).toBe(true);
        writeMuted(s, false);
        expect(readMuted(s)).toBe(false);
        expect(s.data[MUTE_KEY]).toBeUndefined();
    });

    it('is safe when the storage fails', () => {
        const broken = {
            getItem: () => {
                throw new Error('denied');
            },
            setItem: () => {
                throw new Error('full');
            },
            removeItem: () => {
                throw new Error('denied');
            },
        };
        expect(readMuted(broken)).toBe(false);
        expect(() => writeMuted(broken, true)).not.toThrow();
        expect(() => writeMuted(undefined, true)).not.toThrow();
    });

    it('takes only its own word for muted', () => {
        expect(readMuted(storage({ [MUTE_KEY]: 'maybe' }))).toBe(false);
        expect(readMuted(storage({ [MUTE_KEY]: '1' }))).toBe(true);
    });
});

describe('where the player says that there is no voice', () => {
    const none: VoiceChoice = { status: 'none' };
    const ready: VoiceChoice = { status: 'ready', voice: voice('Zira', 'en-US') };
    const where = (o: Partial<Parameters<typeof noVoiceNote>[0]>) => noVoiceNote({ lang: 'en', choice: none, phase: 'ready', live: false, hasSteps: false, ...o });

    it('says it on the start card of a session that is all there, as before', () => {
        expect(where({})).toBe('start');
    });

    it('says it on the planning card of a session that is still arriving, where the start card never shows', () => {
        expect(where({ live: true, phase: 'ready', hasSteps: false })).toBe('planning');
    });

    it('says it quietly near the controls while a session that arrives is told', () => {
        expect(where({ live: true, phase: 'telling', hasSteps: true })).toBe('quiet');
        expect(where({ live: true, phase: 'ended', hasSteps: true })).toBe('quiet');
    });

    it('says nothing in the whole picture, where nothing is told, nor while the first step is about to start', () => {
        expect(where({ live: true, phase: 'whole', hasSteps: true })).toBeNull();
        expect(where({ live: true, phase: 'ready', hasSteps: true })).toBeNull();
    });

    it('does not change a session that is all there: nothing while it is told', () => {
        expect(where({ live: false, phase: 'telling', hasSteps: true })).toBeNull();
        expect(where({ live: false, phase: 'whole', hasSteps: true })).toBeNull();
    });

    it('says nothing to a learner who has a voice (muted or not), while the voices are still being looked for, or with no language', () => {
        for (const phase of ['ready', 'telling', 'ended', 'whole'] as const) {
            expect(where({ live: true, phase, hasSteps: true, choice: ready })).toBeNull();
            expect(where({ live: true, phase, hasSteps: true, choice: { status: 'loading' } })).toBeNull();
            expect(where({ live: true, phase, hasSteps: true, lang: undefined })).toBeNull();
        }
    });
});
