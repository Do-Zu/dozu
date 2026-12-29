import { MockLanguageModelV3 } from 'ai/test';
import { createLlmClient } from '@/ai/llmClient';
import type { WhiteboardBoard } from '@/ai/schemas';
import { BadRequest } from '@/core/error';
import type { LessonSource } from '@/services/chat/lessonSource';
import type { LessonBoardRow } from '@/repositories/whiteboard/lessonBoard.repo';
import { checkObjectionReply, checkObjectionSecret } from '../objectionChecks';
import { createLessonBoardService, type LessonBoardRepo } from '../lessonBoard.service';
import { createLessonBoardAskService } from '../lessonBoardAsk.service';

/** "I disagree": a scripted provider and a repository in memory. The real database and HTTP are in `desktop/__tests__/lessonBoard.test.ts`. */
const key = { userId: 1, topicId: 7 };

const lesson: LessonSource = {
    kind: 'video',
    units: [
        { start: 730, text: 'The driver talks to the cluster manager and asks for resources.' },
        { start: 744, text: 'The cluster manager launches executors on the worker nodes.' },
        { start: 769, text: 'The driver turns your code into stages.' },
        { start: 782, text: 'The tasks go out to the executors.' },
    ],
};

const board: WhiteboardBoard = {
    shape: 'map',
    question: 'The Driver asks for resources. What does the Cluster Manager do next?',
    parts: [
        { id: 'driver', title: 'Driver', note: 'asks', source: 'lesson', at: '12:10', quote: 'talks to the cluster manager and asks for resources' },
        { id: 'slot', title: '?', note: '', source: 'lesson', at: '12:24', quote: 'The cluster manager launches executors on the worker nodes' },
        { id: 'tasks', title: 'Tasks', note: 'go out', source: 'lesson', at: '13:02', quote: 'The tasks go out to the executors' },
    ],
    links: [
        { from: 'driver', to: 'slot', label: 'then' },
        { from: 'slot', to: 'tasks', label: 'next' },
    ],
    slotPartId: 'slot',
    answerIdea: ['The cluster manager starts executors on the worker nodes'],
    answerTitle: 'Launches executors',
    explain: { question: 'q', keyPoints: ['a', 'b'], modelAnswer: 'm' },
    card: { front: 'f', back: 'b' },
    better: 'board',
    needsScreen: false,
};

const supportedAtDriver = { verdict: 'supported', reply: 'The Driver does ask first [12:10].', quote: 'talks to the cluster manager and asks for resources', at: '12:10', correction: '' };
const supportedAtSlot = { verdict: 'supported' as const, reply: 'The lesson says so.', quote: 'The cluster manager launches executors on the worker nodes', at: '12:24', correction: '' };

function memoryRepo() {
    let row: LessonBoardRow | undefined;
    const repo: LessonBoardRepo = {
        find: async () => row,
        replace: async (_key, next) => {
            row = { ...next, boardId: 1, userId: 1, topicId: 7, format: 1, step: 'board', cardId: null, messages: [], createdAt: new Date(), updatedAt: new Date() } as LessonBoardRow;
            return row;
        },
        modify: async (_key, boardId, change) => {
            if (!row || row.boardId !== boardId) return undefined;
            const changed = change(row);
            if (changed) row = { ...row, ...changed, updatedAt: new Date() } as LessonBoardRow;
            return row;
        },
        remove: async () => {
            row = undefined;
        },
    };
    return { repo, get row() { return row!; } };
}

/** Replies in order, the last one repeating. `hold` makes a reply wait until the test lets it go. */
function setup(replies: unknown[], progress: Record<string, unknown> = {}) {
    let call = 0;
    const prompts: string[] = [];
    let release: (() => void) | undefined;
    let hold: Promise<void> | undefined;
    const model = new MockLanguageModelV3({
        doGenerate: async options => {
            prompts.push(
                options.prompt
                    .filter(message => message.role === 'user')
                    .flatMap(message => (Array.isArray(message.content) ? message.content : []))
                    .map(part => (part.type === 'text' ? part.text : ''))
                    .join('\n')
            );
            if (hold) await hold;
            const reply = replies[Math.min(call++, replies.length - 1)];
            return {
                content: [{ type: 'text', text: typeof reply === 'string' ? reply : JSON.stringify(reply) }],
                finishReason: { unified: 'stop', raw: 'stop' },
                usage: { inputTokens: { total: 1, noCache: 1 }, outputTokens: { total: 1, text: 1 } },
                warnings: [],
            } as never;
        },
    });
    const llm = createLlmClient({
        maxRetries: 0,
        resolver: {
            listModels: async () => [],
            resolve: async selection => ({ model, capabilities: { structured: 'prompt' }, selection: selection ?? { connectionId: 'any', modelId: 'any' } }),
        },
    });
    const memory = memoryRepo();
    let clock = 5000;
    const ask = createLessonBoardAskService({ llm, repo: memory.repo, loadSource: async () => lesson, now: () => (clock += 10) });
    const boards = createLessonBoardService({ llm, repo: memory.repo, loadSource: async () => lesson, hasModel: async () => true });
    const ready = memory.repo.replace(key, {
        passage: { kind: 'video', start: 730, end: 782 },
        kind: 'fits',
        confusion: '',
        board,
        learnerItems: {},
        progress: { language: 'en', answers: [], shown: false, draft: '', ...progress },
    });
    return {
        ask,
        boards,
        memory,
        model,
        prompts,
        ready,
        holdNext() {
            hold = new Promise<void>(resolve => (release = resolve));
        },
        let() {
            release?.();
            hold = undefined;
        },
    };
}

const object = (ctx: ReturnType<typeof setup>, id: string, objection = 'I think the driver launches the executors', signal?: AbortSignal) =>
    ctx.ask.object({ ...key, title: 'Spark', body: { id, objection } }, signal);

describe('"I disagree"', () => {
    it('quotes the lesson when it backs the board, and keeps the objection with the board', async () => {
        const ctx = setup([supportedAtDriver]);
        await ctx.ready;

        const result = await object(ctx, 'o1');

        expect(result).toMatchObject({ verdict: 'supported', reply: 'The Driver does ask first [12:10].', quote: 'talks to the cluster manager and asks for resources', at: '12:10' });
        expect(ctx.model.doGenerateCalls).toHaveLength(1);
        const stored = (ctx.memory.row.progress as { objections: Array<Record<string, unknown>> }).objections;
        expect(stored).toHaveLength(1);
        expect(stored[0]).toMatchObject({ id: 'o1', text: 'I think the driver launches the executors', verdict: 'supported', afterAnswer: false });
        // the objection is the learner's own words, in a block of its own
        expect(ctx.prompts[0]).toContain('<objection>\nI think the driver launches the executors\n</objection>');
    });

    it('is saved once however often the same id arrives, and the second try costs no request', async () => {
        const ctx = setup([supportedAtDriver]);
        await ctx.ready;

        await object(ctx, 'same');
        await object(ctx, 'same');

        expect(ctx.model.doGenerateCalls).toHaveLength(1);
        expect((ctx.memory.row.progress as { objections: unknown[] }).objections).toHaveLength(1);
    });

    describe('while the box is empty', () => {
        it('sends a reply back once that quotes the line holding the answer, and costs two requests', async () => {
            const ctx = setup([supportedAtSlot, supportedAtDriver]);
            await ctx.ready;

            const result = await object(ctx, 'o2');

            expect(ctx.model.doGenerateCalls).toHaveLength(2);
            expect(ctx.prompts[1]).toContain('holds the answer');
            expect(result).toMatchObject({ quote: 'talks to the cluster manager and asks for resources', at: '12:10' });
        });

        it('sends a reply back once that states the answer in its words', async () => {
            const ctx = setup([{ ...supportedAtDriver, reply: 'The manager launches executors, the lesson says [12:10].' }, supportedAtDriver]);
            await ctx.ready;

            await object(ctx, 'o3');

            expect(ctx.model.doGenerateCalls).toHaveLength(2);
            expect(ctx.prompts[1]).toContain('states the answer');
        });

        it('lets a supported reply go without a quote when only the line with the answer could back the board', async () => {
            const ctx = setup([{ verdict: 'supported', reply: 'The lesson backs the board. Type your idea in the box and check it.', quote: '', at: '', correction: '' }]);
            await ctx.ready;

            const result = await object(ctx, 'o4');

            expect(ctx.model.doGenerateCalls).toHaveLength(1);
            expect(result).toMatchObject({ verdict: 'supported', quote: '' });
        });

        it('keeps only the verdict, with no quote, when the second reply fails too, and never costs a third request', async () => {
            const ctx = setup([supportedAtSlot]);
            await ctx.ready;

            const result = await object(ctx, 'o5');

            expect(ctx.model.doGenerateCalls).toHaveLength(2);
            expect(result).toMatchObject({ verdict: 'supported', reply: null, quote: '', at: '' });
            expect(JSON.stringify(ctx.memory.row.progress)).not.toContain('"quote":"The cluster manager launches');
        });

        it('holds the correction back until the box is filled, then gives it with the answer', async () => {
            const wrong = { verdict: 'wrong', reply: 'The board is too narrow here.', quote: '', at: '', correction: 'The manager launches executors on the worker nodes.' };
            const ctx = setup([wrong]);
            await ctx.ready;

            const result = await object(ctx, 'o6');

            expect(result.correction).toBe('');
            expect(JSON.stringify(result)).not.toContain('launches executors');
            const before = (await ctx.boards.overview(key)).board!;
            expect(before.doubted).toBe(true);
            expect(JSON.stringify(before)).not.toContain('launches executors');
            expect(before.objections[0].correction).toBe('');

            const revealed = await ctx.boards.reveal(key);
            expect(revealed.objections[0].correction).toBe('The manager launches executors on the worker nodes.');
            expect((await ctx.boards.overview(key)).board!.objections[0].correction).toContain('launches executors');
        });

        it('gives the correction at once when the box was filled while the tutor was judging', async () => {
            const wrong = { verdict: 'too_simple', reply: 'The board leaves this out.', quote: '', at: '', correction: 'It also reports back.' };
            const ctx = setup([wrong]);
            await ctx.ready;
            ctx.holdNext();

            const pending = object(ctx, 'o7');
            while (ctx.prompts.length === 0) await new Promise(resolve => setTimeout(resolve, 5));
            await ctx.boards.reveal(key);
            ctx.let();
            const result = await pending;

            expect(result.correction).toBe('It also reports back.');
            expect((ctx.memory.row.progress as { shown: boolean }).shown).toBe(true);
        });
    });

    it('may quote any line once the box is filled', async () => {
        const ctx = setup([supportedAtSlot], { shown: true });
        await ctx.ready;

        const result = await object(ctx, 'o8');

        expect(ctx.model.doGenerateCalls).toHaveLength(1);
        expect(result.quote).toContain('launches executors');
        expect((ctx.memory.row.progress as { objections: Array<{ afterAnswer: boolean }> }).objections[0].afterAnswer).toBe(true);
    });

    it('sends a wrong or too simple verdict without a correction back once', async () => {
        const ctx = setup([{ verdict: 'wrong', reply: 'The board is wrong here.', quote: '', at: '', correction: '' }, { verdict: 'wrong', reply: 'The board is wrong here.', quote: '', at: '', correction: 'It reports back.' }]);
        await ctx.ready;

        await object(ctx, 'o9');

        expect(ctx.model.doGenerateCalls).toHaveLength(2);
        expect(ctx.prompts[1]).toContain('correction');
    });

    it('is written to the progress as it is now, so a check or a draft saved meanwhile stays', async () => {
        const ctx = setup([supportedAtDriver]);
        await ctx.ready;
        ctx.holdNext();

        const pending = object(ctx, 'o10');
        while (ctx.prompts.length === 0) await new Promise(resolve => setTimeout(resolve, 5));
        await ctx.boards.save(key, { draft: 'typed while waiting', askDraft: 'my question' });
        ctx.let();
        await pending;

        expect(ctx.memory.row.progress).toMatchObject({ draft: 'typed while waiting', askDraft: 'my question', objections: [expect.objectContaining({ id: 'o10' })] });
    });

    it('is refused before any request when it is not right', async () => {
        const ctx = setup([supportedAtDriver]);
        await ctx.ready;

        await expect(object(ctx, 'bad id')).rejects.toBeInstanceOf(BadRequest);
        await expect(object(ctx, 'ok', '   ')).rejects.toBeInstanceOf(BadRequest);
        await expect(object(ctx, 'ok', 'x'.repeat(501))).rejects.toBeInstanceOf(BadRequest);
        await expect(ctx.ask.object({ ...key, title: 'x', body: { id: 'ok', objection: 5 } })).rejects.toBeInstanceOf(BadRequest);
        expect(ctx.model.doGenerateCalls).toHaveLength(0);
    });

    it('is not saved when the request is cancelled', async () => {
        const ctx = setup([supportedAtDriver]);
        await ctx.ready;
        const gone = new AbortController();
        gone.abort();

        await expect(object(ctx, 'o11', 'I disagree', gone.signal)).rejects.toBeDefined();

        expect((ctx.memory.row.progress as { objections?: unknown[] }).objections ?? []).toEqual([]);
    });

    it('is what step 5 reads to withhold the review card: doubted, and still disagreeing', async () => {
        const ctx = setup([{ verdict: 'too_simple', reply: 'The board leaves out reports.', quote: '', at: '', correction: 'Executors report back.' }]);
        await ctx.ready;

        await object(ctx, 'o12');
        await ctx.boards.save(key, { stillDisagrees: true });

        expect((await ctx.boards.overview(key)).board).toMatchObject({ doubted: true, stillDisagrees: true });
    });
});

describe('the checks of an objection while the box is empty', () => {
    const secret = { answerTitle: 'Launches executors', at: '12:24', quote: 'The cluster manager launches executors on the worker nodes' };
    const base = { verdict: 'supported' as const, reply: 'Fine.', quote: '', at: '', correction: '' };

    it('refuses the answer in the reply or the correction, in any case and with other punctuation', () => {
        expect(checkObjectionSecret({ ...base, reply: 'It LAUNCHES, executors.' }, secret)).toHaveLength(1);
        expect(checkObjectionSecret({ ...base, verdict: 'wrong', correction: 'It launches executors first.' }, secret)).toHaveLength(1);
        expect(checkObjectionSecret({ ...base, reply: 'It launches nothing.' }, secret)).toEqual([]);
    });

    it('refuses the line that holds the answer, quoted or pointed at, and a part of it', () => {
        expect(checkObjectionSecret({ ...base, quote: 'launches executors on the worker nodes', at: '12:24' }, secret).length).toBeGreaterThan(0);
        expect(checkObjectionSecret({ ...base, reply: 'The lesson says: the cluster manager launches executors on the worker nodes.' }, secret).length).toBeGreaterThan(0);
        expect(checkObjectionSecret({ ...base, quote: 'The driver turns your code into stages', at: '12:49' }, secret)).toEqual([]);
    });

    it('is not applied once the box is filled', () => {
        const units = lesson.units;
        expect(checkObjectionReply({ ...supportedAtSlot }, units, null)).toEqual([]);
        expect(checkObjectionReply({ ...supportedAtSlot }, units, secret).length).toBeGreaterThan(0);
    });
});
