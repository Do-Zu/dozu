import assert from 'node:assert/strict';
import { explainPrompts } from '../prompts';
import { runExplainSession, type ExplainEvent, type ExplainStreamer } from '../session';
import { caseEn, caseVi, contextEn, contextVi, fakeReply, scripted } from './helpers';

const lesson = caseEn();
const good = fakeReply(lesson, { plan: true, from: 0, breakStep2: false });
const broken = fakeReply(lesson, { plan: true, from: 0, breakStep2: true });
const restOfGood = fakeReply(lesson, { plan: false, from: 1, breakStep2: false });
const restOfBroken = fakeReply(lesson, { plan: false, from: 1, breakStep2: true });
const prompts = explainPrompts({ title: lesson.lesson, kind: lesson.kind, language: 'en', sourceKind: 'video', excerpts: lesson.passage });

type Done = Extract<ExplainEvent, { type: 'done' }>;

async function run(streamer: ExplainStreamer, signal?: AbortSignal, context = contextEn()) {
    const events: ExplainEvent[] = [];
    for await (const event of runExplainSession({ streamer, prompts, context, signal })) events.push(event);
    const done = events.find((event): event is Done => event.type === 'done');
    return { events, done };
}

const types = (events: ExplainEvent[]) => events.map(event => event.type);

describe('an explaining session', () => {
    it('hands over the plan and every step, then finishes with one request', async () => {
        const streamer = scripted([good]);
        const { events, done } = await run(streamer);
        assert.deepEqual(types(events), ['plan', 'step', 'step', 'step', 'done']);
        assert.equal(done?.steps, 3);
        assert.equal(done?.redo, false);
        assert.equal(done?.stopped, undefined);
        assert.equal(streamer.calls.length, 1);
        assert.equal(streamer.calls[0].note, 'steps');
    });

    it('stops the request at the last step of the plan: the final question and the end are never read', async () => {
        let aborted = false;
        let yielded = 0;
        const chunks = good.match(/[\s\S]{1,40}/g) ?? [];
        const streamer: ExplainStreamer = (_prompt, options) =>
            (async function* () {
                options.signal.addEventListener('abort', () => (aborted = true));
                for (const chunk of chunks) {
                    yielded++;
                    yield chunk;
                }
            })();
        const { done } = await run(streamer);
        assert.equal(done?.steps, 3);
        assert.equal(aborted, true, 'the provider request was told to stop');
        assert.ok(yielded < chunks.length, `not read to the end (${yielded} of ${chunks.length})`);
    });

    it('hands over a step while the reply is still being written', async () => {
        let release: () => void = () => undefined;
        const gate = new Promise<void>(resolve => (release = resolve));
        const lines = good.split('\n').filter(Boolean);
        const streamer: ExplainStreamer = () =>
            (async function* () {
                yield lines.slice(0, 2).join('\n') + '\n';
                await gate;
                yield lines.slice(2).join('\n') + '\n';
            })();
        const session = runExplainSession({ streamer, prompts, context: contextEn() });
        assert.equal((await session.next()).value?.type, 'plan');
        assert.equal((await session.next()).value?.type, 'step');
        release();
        const rest: string[] = [];
        for await (const event of session) rest.push(event.type);
        assert.deepEqual(rest, ['step', 'step', 'done']);
    });

    it('mends an id with a space in place of a redo', async () => {
        const slipped = good.replaceAll('"a1"', '"first idea"');
        const streamer = scripted([slipped]);
        const { events, done } = await run(streamer);
        assert.equal(streamer.calls.length, 1);
        assert.equal(done?.stopped, undefined);
        const first = events.find((event): event is Extract<ExplainEvent, { type: 'step' }> => event.type === 'step')!;
        assert.ok(JSON.stringify(first.step).includes('first_idea'));
    });

    it('sends back a word used before the step that introduces it, and tells the redo which', async () => {
        const early = good.replace('"introduce":[{"word":"first idea","is":"the idea the lesson starts from","step":1}]', '"introduce":[{"word":"second idea","is":"the other idea","step":2}]');
        const streamer = scripted([early, restOfGood]);
        await run(streamer);
        assert.equal(streamer.calls.length, 2);
        assert.ok(streamer.calls[1].prompt.includes('before step 2'));
    });

    it('redoes the rest once when a step fails its checks, with the good steps and the problems', async () => {
        const streamer = scripted([broken, restOfGood]);
        const { events, done } = await run(streamer);
        assert.deepEqual(types(events), ['plan', 'step', 'step', 'step', 'done']);
        assert.equal(done?.redo, true);
        assert.equal(done?.stopped, undefined);
        assert.deepEqual(streamer.calls.map(call => call.note), ['steps', 'redo']);
        const redo = streamer.calls[1].prompt;
        assert.ok(redo.includes('"zz"') && redo.includes('not on the board yet'), 'the problem is in the redo');
        assert.ok(redo.includes('"type":"plan"') && redo.includes('Write the rest only'), 'the plan that was accepted is in the redo');
        assert.ok(redo.includes('Start with step 2'));
    });

    it('stops with the finished steps when the redo fails too, and never makes a third request', async () => {
        const streamer = scripted([broken, restOfBroken, good]);
        const { events, done } = await run(streamer);
        assert.equal(done?.stopped, 'redo-failed');
        assert.equal(done?.steps, 1);
        assert.ok((done?.problems.length ?? 0) > 0);
        assert.deepEqual(types(events), ['plan', 'step', 'done']);
        assert.equal(streamer.calls.length, 2);
    });

    it('stops when the provider fails, keeping the steps it has and the error as it was thrown', async () => {
        const failure = new Error('the connection dropped');
        const streamer: ExplainStreamer = () =>
            (async function* () {
                yield good.split('\n').slice(0, 2).join('\n') + '\n';
                throw failure;
            })();
        const { done, events } = await run(streamer);
        assert.equal(done?.stopped, 'provider');
        assert.equal(done?.error, failure);
        assert.equal(done?.steps, 1);
        assert.equal(events.filter(event => event.type === 'step').length, 1);
    });

    it('treats a reply cut off in the middle of a step as a failure to redo', async () => {
        const cut = good.slice(0, good.indexOf('"type":"step","name":"How they work'));
        const streamer = scripted([cut, restOfGood]);
        const { done } = await run(streamer);
        assert.equal(streamer.calls.length, 2);
        assert.equal(done?.stopped, undefined);
        assert.ok(!streamer.calls[1].prompt.includes('undefined'));
    });

    it('sends back a reply that ends or gives its final object before every step, and one with no plan', async () => {
        const lines = good.split('\n').filter(Boolean);
        const noEnd = lines.slice(0, 3).join('\n');
        const cutShort = scripted([noEnd, lines[4]]);
        const first = await run(cutShort);
        assert.equal(first.done?.stopped, 'redo-failed');
        assert.ok(cutShort.calls[1].prompt.includes('The reply stopped before every step of the plan was written.'));

        const missing = [lines[0], lines[1], lines[2], lines[4], lines[5]].join('\n');
        const second = await run(scripted([missing, [lines[4], lines[5]].join('\n')]));
        assert.ok(second.done?.problems[0].includes('names 3 steps but 2 were written'), second.done?.problems.join('|'));

        const noPlan = lines.slice(1).join('\n');
        const third = await run(scripted([noPlan, noPlan]));
        assert.ok(third.done?.problems[0].includes('begin with the plan'));
    });

    it('ends at once when the plan says words alone would help', async () => {
        const text = JSON.stringify({ type: 'plan', title: 'What the word means', steps: [], better: 'words' });
        const { events, done } = await run(scripted([text]));
        assert.deepEqual(types(events), ['plan', 'done']);
        assert.equal(done?.better, 'words');
        assert.equal(done?.stopped, undefined);
    });

    describe('when the reply comes in one chunk, with more objects after the last step', () => {
        const ONE = 1_000_000;
        const wordsPlan = JSON.stringify({ type: 'plan', title: 'What the word means', steps: [], better: 'words' });
        const lastStep = good.split('\n').filter(Boolean)[3];

        it('hands over every step and finishes: the final and the end objects after the last step are not a failure', async () => {
            const streamer = scripted([good], ONE);
            const { events, done } = await run(streamer);
            assert.deepEqual(types(events), ['plan', 'step', 'step', 'step', 'done']);
            assert.equal(done?.steps, 3);
            assert.equal(done?.stopped, undefined);
            assert.equal(done?.redo, false);
            assert.equal(streamer.calls.length, 1, 'no second request');
        });

        it('does not take an extra step after the last one of the plan for a failure', async () => {
            const streamer = scripted([good + lastStep + '\n'], ONE);
            const { events, done } = await run(streamer);
            assert.equal(events.filter(event => event.type === 'step').length, 3);
            assert.equal(done?.stopped, undefined);
            assert.equal(streamer.calls.length, 1);
        });

        it('does not take an end object alone after the last step for a failure', async () => {
            const streamer = scripted([good.split('\n').slice(0, 4).join('\n') + '\n{"type":"end"}\n'], ONE);
            const { done } = await run(streamer);
            assert.equal(done?.stopped, undefined);
            assert.equal(streamer.calls.length, 1);
        });

        it('finishes a words plan followed by more objects', async () => {
            const streamer = scripted([[wordsPlan, ...good.split('\n').filter(Boolean).slice(1)].join('\n') + '\n'], ONE);
            const { events, done } = await run(streamer);
            assert.deepEqual(types(events), ['plan', 'done']);
            assert.equal(done?.better, 'words');
            assert.equal(done?.stopped, undefined);
            assert.equal(streamer.calls.length, 1);
        });

        it('finishes the redo whose whole reply is one chunk, with one request more and no more', async () => {
            const streamer = scripted([broken, restOfGood], ONE);
            const { events, done } = await run(streamer);
            assert.equal(events.filter(event => event.type === 'step').length, 3);
            assert.equal(done?.redo, true);
            assert.equal(done?.stopped, undefined);
            assert.equal(streamer.calls.length, 2);
        });
    });

    it('ignores a second plan', async () => {
        const lines = good.split('\n').filter(Boolean);
        const { events, done } = await run(scripted([[lines[0], lines[0], ...lines.slice(1)].join('\n')]));
        assert.equal(done?.stopped, undefined);
        assert.equal(events.filter(event => event.type === 'plan').length, 1);
    });

    it('tells the model to start from the plan again when the plan itself failed', async () => {
        const wrongPlan = JSON.stringify({ type: 'plan', title: 'Same', steps: [{ name: 'A', board: 'x' }, { name: 'A', board: 'y' }], better: 'board' });
        const streamer = scripted([wrongPlan, good]);
        const { done } = await run(streamer);
        assert.equal(done?.stopped, undefined);
        assert.ok(streamer.calls[1].prompt.includes('Write the whole reply again, from the plan'));
    });

    it('is the same in Vietnamese: the plan and the steps are checked against the language', async () => {
        const vi = caseVi();
        const text = fakeReply(vi, { plan: true, from: 0, breakStep2: false });
        const viPrompts = explainPrompts({ title: vi.lesson, kind: vi.kind, language: 'vi', sourceKind: 'video', excerpts: vi.passage });
        const events: ExplainEvent[] = [];
        for await (const event of runExplainSession({ streamer: scripted([text]), prompts: viPrompts, context: contextVi() })) events.push(event);
        assert.deepEqual(types(events), ['plan', 'step', 'step', 'step', 'done']);
    });

    it('stops the provider request and says nothing more when the learner leaves', async () => {
        const controller = new AbortController();
        let aborted = false;
        const lines = good.split('\n').filter(Boolean);
        const streamer: ExplainStreamer = (_prompt, options) =>
            (async function* () {
                options.signal.addEventListener('abort', () => (aborted = true));
                yield lines[0] + '\n';
                yield lines[1] + '\n';
                controller.abort();
                yield lines[2] + '\n';
                yield lines[3] + '\n';
            })();
        const { events } = await run(streamer, controller.signal);
        assert.equal(aborted, true);
        assert.deepEqual(types(events), ['plan', 'step']);
    });
});
