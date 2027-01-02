import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StepQuestion } from '@/components/whiteboard-player/questions';
import type { Step } from '@/components/whiteboard-player/types';
import { LessonBoardRequestError, type BoardOverview, type BoardSnapshot, type ExplainBody, type ExplainEvent } from '../../types/lessonBoard.type';
import { createLessonBoardStore, type BoardRequest, type LessonBoardApi } from '../lessonBoard.store';

const request: BoardRequest = {
    passage: { kind: 'video', start: 730, end: 795 },
    label: '12:10 to 13:15',
    words: 60,
    kind: 'why',
    confusion: 'why the second time is faster',
    screenNote: '',
};

const step = (name: string, at = '12:12'): Step => ({ name, sentences: [{ say: `${name} is told.`, source: 'lesson', at, moves: [] }] });
const plan = (...names: string[]): ExplainEvent => ({ type: 'plan', title: 'Why it works', steps: names });
const stepEvent = (index: number, name = `Step ${index + 1}`): ExplainEvent => ({ type: 'step', index, step: step(name) });
const done: ExplainEvent = { type: 'done', outcome: 'complete', steps: 2 };
const question = (name = 'A', stepNumber = 1): StepQuestion => ({ ask: `Which part is ${name}?`, answer: name, why: `${name} is why.`, help: { step: stepNumber, sentence: 1 } });
const questionEvent = (index: number, given: StepQuestion = question(`Q${index + 1}`, index + 1)): ExplainEvent => ({ type: 'question', index, question: given });

/**
 * An explanation that arrives when the test says so, and ends when the request is closed. With `keepOpen` it stays open after the
 * end, as the connection does while the questions come, until the test closes it (`close`) or the request is closed.
 */
function channel(keepOpen = false) {
    const queue: Array<ExplainEvent | Error | null> = [];
    let wake: (() => void) | null = null;
    let signal!: AbortSignal;
    let body!: ExplainBody;
    const push = (...items: Array<ExplainEvent | Error>) => {
        queue.push(...items);
        wake?.();
    };
    /** The server closes the connection. */
    const close = () => {
        queue.push(null);
        wake?.();
    };
    async function* run(b: ExplainBody, s: AbortSignal): AsyncGenerator<ExplainEvent> {
        body = b;
        signal = s;
        for (;;) {
            while (queue.length === 0) {
                // a request that is closed ends, as a fetch does
                if (s.aborted) throw new DOMException('Aborted', 'AbortError');
                await new Promise<void>((resolve, reject) => {
                    wake = resolve;
                    s.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
                });
            }
            const next = queue.shift()!;
            if (next === null) return;
            if (next instanceof Error) throw next;
            yield next;
            if (next.type === 'done' && !keepOpen) return;
        }
    }
    return { run, push, close, signal: () => signal, body: () => body };
}

const stored = { boardId: 7, step: 'board', kind: 'auto' } as unknown as BoardSnapshot;

async function setup(overview: Partial<BoardOverview> = {}, options: { keepOpen?: boolean; questionsOn?: () => boolean } = {}) {
    const channels: ReturnType<typeof channel>[] = [];
    const api = {
        overview: vi.fn<LessonBoardApi['overview']>(async () => ({ available: true, sourceKind: 'video', providerReady: true, board: null, ...overview })),
        make: vi.fn<LessonBoardApi['make']>(),
        save: vi.fn<LessonBoardApi['save']>(async () => ({ updatedAt: 'x' })),
        checkAnswer: vi.fn<LessonBoardApi['checkAnswer']>(),
        reveal: vi.fn<LessonBoardApi['reveal']>(),
        ask: vi.fn<LessonBoardApi['ask']>(),
        explain: vi.fn<LessonBoardApi['explain']>((body, signal) => {
            const c = channel(options.keepOpen);
            channels.push(c);
            return c.run(body, signal);
        }),
        object: vi.fn<LessonBoardApi['object']>(),
        remove: vi.fn<LessonBoardApi['remove']>(),
    };
    const store = createLessonBoardStore({ api, language: () => 'vi', saveDelayMs: 1000, questionsOn: options.questionsOn });
    await store.load();
    store.open(request, 795);
    return { api, store, channels };
}

const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => vi.useRealTimers());

describe('explaining a passage (the trial)', () => {
    it('asks the Local Service for the passage in the language of the board, and opens the explanation at once', async () => {
        const { store, api, channels } = await setup();
        const run = store.explain();
        expect(store.getState().phase).toBe('explaining');
        expect(store.getState().explanation).toMatchObject({ title: '', plan: [], steps: [], questions: [], status: 'arriving', lit: '' });
        await flush();
        expect(api.explain).toHaveBeenCalledTimes(1);
        expect(channels[0].body()).toEqual({ passage: request.passage, kind: 'why', confusion: 'why the second time is faster', language: 'vi', questions: true });
        channels[0].push(done);
        await run;
    });

    it('takes the plan, then each step as it arrives, and is complete at the end', async () => {
        const { store, channels } = await setup();
        const run = store.explain();
        await flush();
        channels[0].push(plan('First', 'Second'));
        await flush();
        expect(store.getState().explanation).toMatchObject({ title: 'Why it works', plan: ['First', 'Second'], steps: [], status: 'arriving' });
        channels[0].push(stepEvent(0, 'First'));
        await flush();
        expect(store.getState().explanation?.steps.map((s) => s.name)).toEqual(['First']);
        channels[0].push(stepEvent(1, 'Second'), done);
        await run;
        expect(store.getState().explanation).toMatchObject({ status: 'complete' });
        expect(store.getState().explanation?.steps.map((s) => s.name)).toEqual(['First', 'Second']);
        expect(store.getState().phase).toBe('explaining');
    });

    it('does not take a step twice or out of order', async () => {
        const { store, channels } = await setup();
        const run = store.explain();
        await flush();
        channels[0].push(plan('First', 'Second', 'Third'), stepEvent(1, 'Second'), stepEvent(0, 'First'), stepEvent(0, 'First again'), stepEvent(1, 'Second'), done);
        await run;
        expect(store.getState().explanation?.steps.map((s) => s.name)).toEqual(['First', 'Second']);
    });

    it('stores nothing and does not touch the stored board: no save, no make', async () => {
        const { store, api, channels } = await setup({ board: stored });
        store.startNew();
        const run = store.explain();
        await flush();
        channels[0].push(plan('First'), stepEvent(0, 'First'), done);
        await run;
        await vi.advanceTimersByTimeAsync(5000);
        expect(api.save).not.toHaveBeenCalled();
        expect(api.make).not.toHaveBeenCalled();
        expect(store.getState().existing).toBe(stored);
        await store.close();
        expect(store.getState().existing).toBe(stored);
    });

    it('goes back to the choice, with the error, when the request fails before the first step', async () => {
        const { store, channels } = await setup();
        const run = store.explain();
        await flush();
        channels[0].push(plan('First'), new LessonBoardRequestError('The provider is busy.', undefined, 'provider_error'));
        await run;
        expect(store.getState()).toMatchObject({ phase: 'choose', explanation: null, error: { code: 'provider_error' } });
        expect(store.getState().request).toEqual(request);
    });

    it('tells the learner there is no provider, as a board does, when the request fails at once for that', async () => {
        const { store, api } = await setup();
        // a request that fails at once, before anything is read
        api.explain.mockImplementationOnce(() => ({
            [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new LessonBoardRequestError('No provider.', 409, 'no_provider')) }),
        }));
        await store.explain();
        expect(store.getState()).toMatchObject({ phase: 'noProvider', explanation: null, providerReady: false });
    });

    it('keeps the steps that came when the request fails in the middle, and says the connection is lost', async () => {
        const { store, channels } = await setup();
        const run = store.explain();
        await flush();
        channels[0].push(plan('First', 'Second'), stepEvent(0, 'First'), new LessonBoardRequestError('Stopped.', undefined, 'provider_error'));
        await run;
        const { explanation, phase } = store.getState();
        expect(phase).toBe('explaining');
        expect(explanation).toMatchObject({ status: 'lost', plan: ['First', 'Second'] });
        expect(explanation?.steps.map((s) => s.name)).toEqual(['First']);
    });

    it('says why it stopped: the provider stopped or the connection was lost, or what came did not pass the checks of the app', async () => {
        const reasons: Array<[LessonBoardRequestError, string]> = [
            [new LessonBoardRequestError('Stopped.', undefined, 'provider_error'), 'provider'],
            [new LessonBoardRequestError('The connection closed.'), 'provider'],
            [new LessonBoardRequestError('It did not pass the checks of the app.', undefined, 'invalid_output'), 'checks'],
        ];
        for (const [error, because] of reasons) {
            const { store, channels } = await setup();
            const run = store.explain();
            await flush();
            channels[0].push(plan('First', 'Second'), stepEvent(0, 'First'), error);
            await run;
            expect(store.getState().explanation).toMatchObject({ status: 'lost', lostBecause: because });
        }
    });

    it('has no reason while it arrives or when it is complete', async () => {
        const { store, channels } = await setup();
        const run = store.explain();
        await flush();
        expect(store.getState().explanation?.lostBecause).toBeUndefined();
        channels[0].push(plan('First'), stepEvent(0, 'First'), done);
        await run;
        expect(store.getState().explanation?.lostBecause).toBeUndefined();
    });

    describe('asking again after the connection was lost', () => {
        /** An explanation with two of three steps that then lost its connection, and a second request that the test drives. */
        async function lost(error: Error = new LessonBoardRequestError('Stopped.', undefined, 'provider_error')) {
            const { store, channels, api } = await setup();
            const first = store.explain();
            await flush();
            channels[0].push(plan('One', 'Two', 'Three'), stepEvent(0, 'One'), stepEvent(1, 'Two'), error);
            await first;
            const before = store.getState().explanation!;
            expect(before.status).toBe('lost');
            return { store, channels, api, before };
        }

        it('keeps the steps on screen, with the same id, while the new request runs, and says it is asking again', async () => {
            const { store, channels, before } = await lost();
            const again = store.explain();
            await flush();
            const { explanation, phase } = store.getState();
            expect(phase).toBe('explaining');
            expect(explanation?.id).toBe(before.id);
            expect(explanation?.steps.map((s) => s.name)).toEqual(['One', 'Two']);
            expect(explanation).toMatchObject({ status: 'lost', retrying: true });
            expect(channels).toHaveLength(2);
            channels[1].push(plan('A', 'B'));
            await flush();
            expect(store.getState().explanation?.id, 'the plan of the new one does not replace the steps that are told').toBe(before.id);
            expect(store.getState().explanation?.steps.map((s) => s.name)).toEqual(['One', 'Two']);
            channels[1].push(stepEvent(0, 'A'), stepEvent(1, 'B'), done);
            await again;
        });

        it('swaps to the new explanation, with a new id, when its first step arrives', async () => {
            const { store, channels, before } = await lost();
            const again = store.explain();
            await flush();
            channels[1].push(plan('A', 'B', 'C'), stepEvent(0, 'A'));
            await flush();
            const { explanation } = store.getState();
            expect(explanation?.id).not.toBe(before.id);
            expect(explanation).toMatchObject({ title: 'Why it works', plan: ['A', 'B', 'C'], status: 'arriving', lit: '' });
            expect(explanation?.steps.map((s) => s.name)).toEqual(['A']);
            expect(explanation?.retrying).toBeFalsy();
            channels[1].push(stepEvent(1, 'B'), stepEvent(2, 'C'), done);
            await again;
            expect(store.getState().explanation?.status).toBe('complete');
        });

        it.each([
            ['the provider fails', new LessonBoardRequestError('Stopped.', undefined, 'provider_error'), 'provider_error'],
            ['the connection is lost', new LessonBoardRequestError('Offline.'), 'connection_lost'],
            ['what came does not pass the checks', new LessonBoardRequestError('Bad.', undefined, 'invalid_output'), 'invalid_output'],
            ['there is no provider', new LessonBoardRequestError('No provider.', undefined, 'no_provider'), 'no_provider'],
        ])('keeps the old steps and shows the reason when, before any new step, %s, and lets the learner try again', async (_what, error, code) => {
            const { store, channels, before } = await lost();
            const again = store.explain();
            await flush();
            channels[1].push(plan('A', 'B'), error);
            await again;
            const { explanation, phase } = store.getState();
            expect(phase).toBe('explaining');
            expect(explanation?.id).toBe(before.id);
            expect(explanation?.steps.map((s) => s.name)).toEqual(['One', 'Two']);
            expect(explanation).toMatchObject({ status: 'lost', retrying: false, retryError: { code } });
            // and the learner may try again, which clears the reason while it runs
            const third = store.explain();
            await flush();
            expect(store.getState().explanation).toMatchObject({ retrying: true, retryError: null });
            expect(channels).toHaveLength(3);
            channels[2].push(done);
            await third;
        });

        it('does not start a second request while one is being asked', async () => {
            const { store, channels, api } = await lost();
            const again = store.explain();
            await flush();
            void store.explain();
            await flush();
            expect(api.explain).toHaveBeenCalledTimes(2);
            channels[1].push(done);
            await again;
        });

        it('goes to the chat when the new request answers that words fit better', async () => {
            const { store, channels } = await lost();
            const again = store.explain();
            await flush();
            channels[1].push(plan(), { type: 'done', outcome: 'words', steps: 0 });
            await again;
            expect(store.getState()).toMatchObject({ phase: 'chat', chatReason: 'better_chat', explanation: null });
        });

        it('stops the new request and forgets the explanation when the panel is closed or "I\'m stuck here" is pressed', async () => {
            type Store = ReturnType<typeof createLessonBoardStore>;
            for (const stop of [(s: Store) => s.close(), (s: Store) => s.open(request, 800), (s: Store) => s.stopExplaining()]) {
                const { store, channels } = await lost();
                const again = store.explain();
                await flush();
                await stop(store);
                await again;
                expect(channels[1].signal().aborted).toBe(true);
                expect(store.getState().explanation).toBeNull();
            }
        });

        it('stops the new request when the page is left, and the kept steps do not wait for it', async () => {
            const { store, channels } = await lost();
            const again = store.explain();
            await flush();
            store.stop();
            await again;
            expect(channels[1].signal().aborted).toBe(true);
            expect(store.getState().explanation).toMatchObject({ status: 'lost', retrying: false });
        });

        it('keeps a failed first try as it was: it goes back to the choice, with nothing to keep', async () => {
            const { store, channels } = await setup();
            const run = store.explain();
            await flush();
            channels[0].push(new LessonBoardRequestError('Down.', undefined, 'provider_error'));
            await run;
            expect(store.getState()).toMatchObject({ phase: 'choose', explanation: null });
        });
    });

    it('offers the lesson chat instead when the writer thinks words fit better, and shows no board', async () => {
        const { store, channels } = await setup();
        const run = store.explain();
        await flush();
        channels[0].push({ type: 'done', outcome: 'words', steps: 0 });
        await run;
        expect(store.getState()).toMatchObject({ phase: 'chat', chatReason: 'better_chat', explanation: null });
    });

    it('stops the request and forgets the explanation when the learner closes the panel, and nothing is sent again', async () => {
        const { store, api, channels } = await setup();
        const run = store.explain();
        await flush();
        channels[0].push(plan('First'), stepEvent(0, 'First'));
        await flush();
        await store.close();
        expect(channels[0].signal().aborted).toBe(true);
        await run;
        expect(store.getState()).toMatchObject({ phase: 'closed', explanation: null, request: null });
        channels[0].push(stepEvent(1, 'Late'));
        await flush();
        expect(store.getState().explanation).toBeNull();
        expect(api.explain).toHaveBeenCalledTimes(1);
    });

    it('goes back to the choice, with what the learner chose, when the learner stops it', async () => {
        const { store, channels } = await setup();
        const run = store.explain();
        await flush();
        channels[0].push(plan('First'));
        await flush();
        store.stopExplaining();
        await run;
        expect(channels[0].signal().aborted).toBe(true);
        expect(store.getState()).toMatchObject({ phase: 'choose', explanation: null, request });
        store.stopExplaining();
        expect(store.getState().phase).toBe('choose');
    });

    it('stops the request when the page is left', async () => {
        const { store, channels } = await setup();
        void store.explain();
        await flush();
        store.stop();
        expect(channels[0].signal().aborted).toBe(true);
    });

    it('stops the first request when another explanation starts, and the first one never changes the second', async () => {
        const { store, channels } = await setup();
        const first = store.explain();
        await flush();
        channels[0].push(plan('Old'), stepEvent(0, 'Old'));
        await flush();
        const idBefore = store.getState().explanation!.id;
        const second = store.explain();
        await flush();
        expect(channels[0].signal().aborted).toBe(true);
        expect(store.getState().explanation).toMatchObject({ plan: [], steps: [], status: 'arriving' });
        expect(store.getState().explanation!.id).not.toBe(idBefore);
        channels[1].push(plan('New'), stepEvent(0, 'New'), done);
        channels[0].push(stepEvent(1, 'Late'));
        await Promise.all([first, second]);
        expect(store.getState().explanation?.steps.map((s) => s.name)).toEqual(['New']);
    });

    it('stops the request when "I\'m stuck here" is pressed again, and shows the choice', async () => {
        const { store, channels } = await setup();
        void store.explain();
        await flush();
        store.open(request, 800);
        expect(channels[0].signal().aborted).toBe(true);
        expect(store.getState()).toMatchObject({ phase: 'choose', explanation: null });
    });

    it('keeps which line of the lesson the sentence being told comes from, and only while an explanation is open', async () => {
        const { store, channels } = await setup();
        store.setExplainLit('12:12');
        expect(store.getState().explanation).toBeNull();
        const run = store.explain();
        await flush();
        store.setExplainLit('12:12');
        expect(store.getState().explanation?.lit).toBe('12:12');
        store.setExplainLit('');
        expect(store.getState().explanation?.lit).toBe('');
        channels[0].push(done);
        await run;
    });

    it('refuses to explain a term, which the lesson chat answers, and with nothing to explain', async () => {
        const { store, api } = await setup();
        store.setRequest({ kind: 'term' });
        await store.explain();
        expect(api.explain).not.toHaveBeenCalled();
        expect(store.getState().phase).toBe('choose');
        const closed = createLessonBoardStore({ api, language: () => 'en' });
        await closed.explain();
        expect(api.explain).not.toHaveBeenCalled();
    });

    describe('the question of each step', () => {
        /** A two-step explanation that is complete, on a connection that stays open for the questions. */
        async function told(options: Parameters<typeof setup>[1] = { keepOpen: true }) {
            const made = await setup({}, options);
            const run = made.store.explain();
            await flush();
            made.channels[0].push(plan('One', 'Two'), stepEvent(0, 'One'), stepEvent(1, 'Two'), done);
            await flush();
            return { ...made, run };
        }

        it('tells the Local Service whether questions are wanted: yes by default, and what the learner chose', async () => {
            const by = async (questionsOn?: () => boolean) => {
                const { store, channels } = await setup({}, { questionsOn });
                const run = store.explain();
                await flush();
                const { questions } = channels[0].body();
                channels[0].push(done);
                await run;
                return questions;
            };
            expect(await by()).toBe(true);
            expect(await by(() => true)).toBe(true);
            expect(await by(() => false)).toBe(false);
        });

        it('asks again with what the learner chooses at that moment', async () => {
            let on = true;
            const { store, channels } = await setup({}, { questionsOn: () => on });
            const first = store.explain();
            await flush();
            channels[0].push(plan('One'), stepEvent(0, 'One'), new LessonBoardRequestError('Stopped.', undefined, 'provider_error'));
            await first;
            on = false;
            const again = store.explain();
            await flush();
            expect(channels[1].body().questions).toBe(false);
            channels[1].push(done);
            await again;
        });

        it('starts with no question', async () => {
            const { store } = await setup();
            void store.explain();
            expect(store.getState().explanation?.questions).toEqual([]);
            store.stopExplaining();
        });

        it('is complete as soon as the end arrives, while the connection stays open, and keeps the questions by step', async () => {
            const { store, channels, run } = await told();
            expect(store.getState().explanation).toMatchObject({ status: 'complete', questions: [] });
            expect(channels[0].signal().aborted).toBe(false);
            channels[0].push(questionEvent(1), questionEvent(0));
            await flush();
            const { explanation } = store.getState();
            expect(explanation?.questions).toEqual([question('Q1', 1), question('Q2', 2)]);
            expect(explanation?.status).toBe('complete');
            channels[0].close();
            await run;
            expect(store.getState().explanation).toMatchObject({ status: 'complete', questions: [question('Q1', 1), question('Q2', 2)] });
            expect(store.getState().phase).toBe('explaining');
        });

        it('keeps a question that came for a later step before the earlier one, with a gap that is not a question', async () => {
            const { store, channels, run } = await told();
            channels[0].push(questionEvent(1));
            await flush();
            const { questions } = store.getState().explanation!;
            expect(questions).toHaveLength(2);
            expect(questions[0]).toBeUndefined();
            expect(questions[1]).toEqual(question('Q2', 2));
            channels[0].close();
            await run;
        });

        it('drops a question for a step that does not exist', async () => {
            const { store, channels, run } = await told();
            channels[0].push(questionEvent(2), questionEvent(7), questionEvent(-1), questionEvent(0.5));
            await flush();
            expect(store.getState().explanation?.questions).toEqual([]);
            channels[0].close();
            await run;
        });

        it('never replaces the question a step already has', async () => {
            const { store, channels, run } = await told();
            channels[0].push(questionEvent(0, question('First', 1)), questionEvent(0, question('Second', 1)));
            await flush();
            expect(store.getState().explanation?.questions).toEqual([question('First', 1)]);
            channels[0].close();
            await run;
        });

        it('ignores a question that is not a question', async () => {
            const { store, channels, run } = await told();
            channels[0].push(
                { type: 'question', index: 0, question: { ask: 'Which?' } } as unknown as ExplainEvent,
                { type: 'question', index: 0, question: null } as unknown as ExplainEvent,
            );
            await flush();
            expect(store.getState().explanation?.questions).toEqual([]);
            channels[0].push(questionEvent(0));
            await flush();
            expect(store.getState().explanation?.questions).toEqual([question('Q1', 1)]);
            channels[0].close();
            await run;
        });

        it.each([
            ['the provider fails', new LessonBoardRequestError('Stopped.', undefined, 'provider_error')],
            ['the connection is lost', new LessonBoardRequestError('Offline.')],
            ['something else throws', new Error('boom')],
            ['what came does not pass the checks', new LessonBoardRequestError('Bad.', undefined, 'invalid_output')],
        ])('is not changed when, after the end, %s', async (_what, error) => {
            const { store, channels, run } = await told();
            channels[0].push(questionEvent(0), error);
            await run;
            const { explanation, phase, error: shown } = store.getState();
            expect(phase).toBe('explaining');
            expect(shown).toBeNull();
            expect(explanation).toMatchObject({ status: 'complete', questions: [question('Q1', 1)] });
            expect(explanation?.steps.map((s) => s.name)).toEqual(['One', 'Two']);
            expect(explanation?.lostBecause).toBeUndefined();
            expect(explanation?.retrying).toBeFalsy();
            expect(explanation?.retryError).toBeUndefined();
        });

        it('is not changed when the connection ends with no question at all', async () => {
            const { store, channels, run } = await told();
            channels[0].close();
            await run;
            expect(store.getState().explanation).toMatchObject({ status: 'complete', questions: [] });
            expect(store.getState().phase).toBe('explaining');
        });

        describe('whether more questions may still come (for a step that goes on by itself)', () => {
            it('they may, until something says they cannot: not at the start, not at the end while the connection is open', async () => {
                const { store } = await setup();
                void store.explain();
                expect(store.getState().explanation?.questionsEnded).toBeFalsy();
                store.stopExplaining();
                const { store: told2, channels, run } = await told();
                expect(told2.getState().explanation?.questionsEnded).toBeFalsy();
                channels[0].push(questionEvent(0));
                await flush();
                expect(told2.getState().explanation?.questionsEnded).toBeFalsy();
                channels[0].close();
                await run;
            });

            it('they cannot, when the connection ends (finished, or nothing came)', async () => {
                const { store, channels, run } = await told();
                channels[0].push(questionEvent(0));
                channels[0].close();
                await run;
                expect(store.getState().explanation?.questionsEnded).toBe(true);
                // and what came is still there
                expect(store.getState().explanation?.questions).toEqual([question('Q1', 1)]);
            });

            it('they cannot, when the end arrives on a connection that is not kept open', async () => {
                const { store, run } = await told({});
                await run;
                expect(store.getState().explanation?.questionsEnded).toBe(true);
            });

            it.each([
                ['the provider fails', new LessonBoardRequestError('Stopped.', undefined, 'provider_error')],
                ['the connection is lost', new LessonBoardRequestError('Offline.')],
                ['something else throws', new Error('boom')],
            ])('they cannot, when after the end %s', async (_what, error) => {
                const { store, channels, run } = await told();
                channels[0].push(error);
                await run;
                expect(store.getState().explanation?.questionsEnded).toBe(true);
                expect(store.getState().explanation?.status).toBe('complete');
            });

            it('they cannot, when none was asked for: the end itself says so, while the connection is still open', async () => {
                const { store } = await told({ keepOpen: true, questionsOn: () => false });
                expect(store.getState().explanation).toMatchObject({ status: 'complete', questionsEnded: true });
            });

            it('they cannot, when the explanation ended with words only (no question is asked for it)', async () => {
                const { store, channels } = await setup({}, { keepOpen: true });
                void store.explain();
                await flush();
                channels[0].push(plan('One'), stepEvent(0, 'One'), { type: 'done', outcome: 'words', steps: 1 });
                await flush();
                expect(store.getState().explanation?.questionsEnded).toBe(true);
                store.stopExplaining();
            });

            it('they may, again, for the explanation that replaces a lost one', async () => {
                const { store, channels } = await setup({}, { keepOpen: true });
                const first = store.explain();
                await flush();
                channels[0].push(plan('One', 'Two'), stepEvent(0, 'One'), new LessonBoardRequestError('Stopped.', undefined, 'provider_error'));
                await first;
                expect(store.getState().explanation?.status).toBe('lost');
                const again = store.explain();
                await flush();
                channels[1].push(plan('One', 'Two'), stepEvent(0, 'One'));
                await flush();
                expect(store.getState().explanation?.questionsEnded).toBeFalsy();
                channels[1].push(stepEvent(1, 'Two'), done);
                await flush();
                expect(store.getState().explanation?.questionsEnded).toBeFalsy();
                channels[1].close();
                await again;
                expect(store.getState().explanation?.questionsEnded).toBe(true);
            });
        });

        it('does not let an explanation that ends with its connection change, when no connection is kept open', async () => {
            const { store, run } = await told({});
            await run;
            expect(store.getState().explanation).toMatchObject({ status: 'complete' });
        });

        it('stops the request, and so the questions, when the learner closes the panel after the end', async () => {
            const { store, channels, run } = await told();
            await store.close();
            expect(channels[0].signal().aborted).toBe(true);
            await run;
            channels[0].push(questionEvent(0));
            await flush();
            expect(store.getState()).toMatchObject({ phase: 'closed', explanation: null });
        });

        it('stops the request when the learner stops, or asks "I\'m stuck here" again, after the end', async () => {
            const stopped = await told();
            stopped.store.stopExplaining();
            expect(stopped.channels[0].signal().aborted).toBe(true);
            await stopped.run;
            expect(stopped.store.getState()).toMatchObject({ phase: 'choose', explanation: null, error: null });

            const again = await told();
            again.store.open(request, 800);
            expect(again.channels[0].signal().aborted).toBe(true);
            await again.run;
            expect(again.store.getState()).toMatchObject({ phase: 'choose', explanation: null });
        });

        it('stops the request when the page is left after the end, and the explanation stays as it was', async () => {
            const { store, channels, run } = await told();
            store.stop();
            expect(channels[0].signal().aborted).toBe(true);
            await run;
            expect(store.getState().explanation).toMatchObject({ status: 'complete' });
            expect(store.getState().error).toBeNull();
        });

        it('does not put a question of an old request into the explanation that came after it', async () => {
            const made = await setup();
            // a request that goes on giving events after it was closed, as a slow connection may
            const late: ExplainEvent[] = [];
            const waker: { wake: (() => void) | null } = { wake: null };
            made.api.explain.mockImplementationOnce(async function* () {
                yield plan('Old');
                yield stepEvent(0, 'Old');
                yield done;
                for (;;) {
                    while (late.length === 0) await new Promise<void>((resolve) => (waker.wake = resolve));
                    yield late.shift()!;
                }
            });
            void made.store.explain();
            await flush();
            expect(made.store.getState().explanation).toMatchObject({ status: 'complete' });
            const second = made.store.explain();
            await flush();
            made.channels[0].push(plan('New'), stepEvent(0, 'New'));
            await flush();
            late.push(questionEvent(0, question('Old', 1)));
            waker.wake?.();
            await flush();
            expect(made.store.getState().explanation?.steps.map((s) => s.name)).toEqual(['New']);
            expect(made.store.getState().explanation?.questions).toEqual([]);
            made.channels[0].push(questionEvent(0, question('New', 1)), done);
            await flush();
            expect(made.store.getState().explanation?.questions).toEqual([question('New', 1)]);
            made.store.stopExplaining();
            await second;
        });

        it('does not put a question into an explanation that was closed', async () => {
            const { store, channels, run } = await told();
            await store.close();
            await run;
            channels[0].push(questionEvent(0));
            await flush();
            expect(store.getState().explanation).toBeNull();
        });

        it('starts a fresh list of questions with the explanation that comes from asking again after the connection was lost', async () => {
            const { store, channels } = await setup({}, { keepOpen: true });
            const first = store.explain();
            await flush();
            channels[0].push(plan('One', 'Two'), stepEvent(0, 'One'), new LessonBoardRequestError('Stopped.', undefined, 'provider_error'));
            await first;
            expect(store.getState().explanation).toMatchObject({ status: 'lost', questions: [] });
            const again = store.explain();
            await flush();
            // a question that cannot belong to what is kept
            channels[1].push(plan('A', 'B'), questionEvent(0));
            await flush();
            expect(store.getState().explanation).toMatchObject({ status: 'lost', retrying: true, questions: [] });
            channels[1].push(stepEvent(0, 'A'), stepEvent(1, 'B'), done, questionEvent(1));
            await flush();
            const { explanation } = store.getState();
            expect(explanation?.steps.map((s) => s.name)).toEqual(['A', 'B']);
            expect(explanation?.questions).toEqual([undefined, question('Q2', 2)]);
            expect(explanation).toMatchObject({ status: 'complete' });
            channels[1].close();
            await again;
        });
    });
});
