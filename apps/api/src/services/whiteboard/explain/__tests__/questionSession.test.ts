import assert from 'node:assert/strict';
import { ProviderError } from '@/ai';
import { runQuestionSession, type QuestionEvent, type QuestionStreamer, type QuestionSummary } from '../questionSession';
import { GOOD_EN, GOOD_VI, lineOf, TEA_EN, TEA_VI } from './questionFixtures';

const prompts = { system: 'system', first: 'first' };
const good2 = { ...GOOD_EN, ask: 'You have to keep tea hot for an hour. Which of the two cups left would you choose?', answer: 'narrow', why: 'The narrow cup has a small open surface, so little heat leaves the tea.', help: { step: 2, sentence: 2 } };

/** A streamer that gives the text in chunks of `size` characters. */
const chunks = (text: string, size = 9): QuestionStreamer =>
    (async function* () {
        for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
    }) as QuestionStreamer;

async function run(streamer: QuestionStreamer, extra: Partial<Parameters<typeof runQuestionSession>[0]> = {}) {
    const events: QuestionEvent[] = [];
    let summary: QuestionSummary | undefined;
    for await (const event of runQuestionSession({ streamer, prompts, steps: TEA_EN, language: 'en', onSummary: done => (summary = done), ...extra })) events.push(event);
    return { events, summary: summary as QuestionSummary | undefined };
}

describe('the session of questions', () => {
    it('hands over a question that passes its checks, with the index of its step from 0', async () => {
        const { events, summary } = await run(chunks(lineOf(1, GOOD_EN)));
        assert.deepEqual(events, [{ type: 'question', index: 0, question: GOOD_EN }]);
        assert.deepEqual([summary?.asked, summary?.kept, summary?.leftOut], [1, 1, {}]);
    });

    it('hands over the questions in step order, as each line is complete and not when the reply ends', async () => {
        let release: () => void = () => undefined;
        const gate = new Promise<void>(resolve => (release = resolve));
        const streamer: QuestionStreamer = (async function* () {
            yield `${lineOf(1, GOOD_EN)}\n`;
            await gate;
            yield lineOf(2, good2);
        }) as QuestionStreamer;
        const generator = runQuestionSession({ streamer, prompts, steps: TEA_EN, language: 'en' });
        const first = await generator.next();
        assert.equal((first.value as QuestionEvent).index, 0, 'the first question came while the reply was still being written');
        release();
        const second = await generator.next();
        assert.equal((second.value as QuestionEvent).index, 1);
        assert.equal((await generator.next()).done, true);
    });

    it('reads chatter, a code fence and a reply cut anywhere in a chunk', async () => {
        const text = `Here you go:\n\`\`\`json\n${lineOf(1, GOOD_EN)}\n${lineOf(2, good2)}\n\`\`\`\n`;
        for (const size of [1, 3, 7, 50, 1000]) assert.equal((await run(chunks(text, size))).events.length, 2, `chunks of ${size}`);
    });

    it('leaves out a question that fails a check, and counts the reason by its code, with no text of the lesson', async () => {
        const { events, summary } = await run(chunks(`${lineOf(1, { ...GOOD_EN, answer: 'nowhere' })}\n${lineOf(2, good2)}`));
        assert.deepEqual(events.map(event => event.index), [1]);
        assert.deepEqual(summary?.leftOut, { 'answer-not-on-board': 1 });
        assert.ok(!JSON.stringify(summary).includes('wide'), 'the summary holds counts and codes only');
    });

    it('leaves out an object that is malformed, or of a step that does not exist, or that came twice, or out of order', async () => {
        const text = [
            '{"type":"question","step":1,"ask":"x"}',
            '{"type":"question","step":1,"ask":"x",}',
            lineOf(9, GOOD_EN),
            lineOf(0, GOOD_EN),
            lineOf(2, good2),
            lineOf(2, good2),
            lineOf(1, GOOD_EN),
        ].join('\n');
        const steps = [...TEA_EN, { name: 'Third', sentences: [{ say: 'One more thing.', moves: [] }] }];
        const { events, summary } = await run(chunks(text), { steps });
        assert.deepEqual(events.map(event => event.index), [1]);
        assert.equal(summary?.leftOut.malformed, 2);
        assert.equal(summary?.leftOut['unknown-step'], 2);
        assert.equal(summary?.leftOut['repeated-step'], 1);
        assert.equal(summary?.leftOut['out-of-order'], 1);
    });

    it('never gives a step that has fewer than three parts a question', async () => {
        const steps = [TEA_EN[0], { name: 'Bare', sentences: [{ say: 'Two cups go.', moves: [{ type: 'keep' as const, stay: ['wide'], go: ['narrow', 'lid'] }] }] }];
        const { events, summary } = await run(chunks(`${lineOf(1, GOOD_EN)}\n${lineOf(2, { ...good2, answer: 'wide' })}`), { steps });
        assert.deepEqual(events.map(event => event.index), [0]);
        assert.equal(summary?.leftOut['too-few-parts'], 1);
    });

    it('checks the question in the language asked for', async () => {
        const vi = await run(chunks(lineOf(1, GOOD_VI)), { steps: TEA_VI, language: 'vi' });
        assert.equal(vi.events.length, 1);
        const wrong = await run(chunks(lineOf(1, GOOD_VI)));
        assert.equal(wrong.events.length, 0);
    });

    it('asks the provider once with the prompts, and stops reading when the last step has its line', async () => {
        const calls: Array<{ prompt: string; system: string; aborted: boolean }> = [];
        let signal: AbortSignal | undefined;
        const streamer: QuestionStreamer = (prompt, options) => {
            signal = options.signal;
            calls.push({ prompt, system: options.system, aborted: options.signal.aborted });
            return (async function* () {
                yield `${lineOf(1, GOOD_EN)}\n${lineOf(2, good2)}\n`;
                yield 'this is never read';
            })();
        };
        await run(streamer);
        assert.deepEqual(calls, [{ prompt: 'first', system: 'system', aborted: false }]);
        assert.equal(signal?.aborted, true);
    });

    it('ends quietly when the provider fails, whatever the failure, and keeps what came before it', async () => {
        for (const failure of [new ProviderError('over quota', 429), new Error('boom'), 'a string']) {
            const streamer: QuestionStreamer = (async function* () {
                yield `${lineOf(1, GOOD_EN)}\n`;
                throw failure;
            }) as QuestionStreamer;
            const { events, summary } = await run(streamer);
            assert.equal(events.length, 1);
            assert.equal(summary?.ended, 'error');
        }
        const nothing: QuestionStreamer = () => {
            throw new Error('at once');
        };
        const { events, summary } = await run(nothing);
        assert.deepEqual([events.length, summary?.ended], [0, 'error']);
    });

    it('ends quietly with nonsense, or with no text at all', async () => {
        for (const text of ['', 'I cannot do that.', '{"type":"question"', '[1,2,3]', '{"a":1}']) {
            const { events, summary } = await run(chunks(text));
            assert.deepEqual([events.length, summary?.kept], [0, 0], text);
        }
    });

    it('stops the provider and hands over nothing more when the learner leaves', async () => {
        const controller = new AbortController();
        let sent: AbortSignal | undefined;
        const streamer: QuestionStreamer = (_prompt, options) => {
            sent = options.signal;
            return (async function* () {
                yield `${lineOf(1, GOOD_EN)}\n`;
                controller.abort();
                yield `${lineOf(2, good2)}\n`;
            })();
        };
        const { events, summary } = await run(streamer, { signal: controller.signal });
        assert.equal(events.length <= 1, true);
        assert.equal(events.some(event => event.index === 1), false);
        assert.equal(sent?.aborted, true);
        assert.equal(summary?.ended, 'aborted');
    });

    it('sends nothing when the learner has already left', async () => {
        const controller = new AbortController();
        controller.abort();
        let called = false;
        const { events } = await run((() => ((called = true), chunks('')('', {} as never))) as QuestionStreamer, { signal: controller.signal });
        assert.deepEqual(events, []);
        assert.equal(called, false);
    });

    it('stops by itself when the provider is too slow, and ends quietly', async () => {
        let sent: AbortSignal | undefined;
        const streamer: QuestionStreamer = (_prompt, options) => {
            sent = options.signal;
            return (async function* () {
                yield `${lineOf(1, GOOD_EN)}\n`;
                await new Promise(resolve => options.signal.addEventListener('abort', resolve, { once: true }));
            })();
        };
        const { events, summary } = await run(streamer, { timeoutMs: 30 });
        assert.equal(events.length, 1);
        assert.equal(summary?.ended, 'timeout');
        assert.equal(sent?.aborted, true);
    });

    it('stops the provider when the one who reads it stops reading', async () => {
        let sent: AbortSignal | undefined;
        const streamer: QuestionStreamer = (_prompt, options) => {
            sent = options.signal;
            return chunks(`${lineOf(1, GOOD_EN)}\n`)('', options);
        };
        const generator = runQuestionSession({ streamer, prompts, steps: TEA_EN, language: 'en' });
        await generator.next();
        await generator.return(undefined);
        assert.equal(sent?.aborted, true);
    });
});
