/* eslint-disable no-undef */
import { ProviderError } from '@/ai/errors';
import { understandQuestion } from '../lessonQuestion';

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

const replying = (rawText: string) => ({ generate: jest.fn().mockResolvedValue({ data: rawText, rawText }) });

const input = {
    title: 'Stress',
    sample: 'Stress affects the body.',
    history: [
        { role: 'user' as const, content: 'What does stress do to telomeres?' },
        { role: 'assistant' as const, content: 'It shortens them.' },
    ],
    question: 'why?',
};

describe('understandQuestion', () => {
    it('searches the rewritten queries and the question as typed', async () => {
        const llm = replying('{"scope":"part","queries":["why stress shortens telomeres"]}');

        await expect(understandQuestion({ ...input, llm })).resolves.toEqual({
            scope: 'part',
            queries: ['why stress shortens telomeres', 'why?'],
        });

        const [type, prompt, request] = llm.generate.mock.calls[0];
        expect(type).toBe('LESSON_CHAT');
        expect(prompt).toContain('Learner: What does stress do to telomeres?');
        expect(request).toMatchObject({ maxRetries: 0 });
    });

    it('takes the whole-lesson scope from the reply', async () => {
        const llm = replying('{"scope":"whole","queries":[]}');

        await expect(understandQuestion({ ...input, llm, question: 'Summarize' })).resolves.toEqual({
            scope: 'whole',
            queries: ['Summarize'],
        });
    });

    it('falls back to the question and the one before it when the reply is not usable', async () => {
        await expect(understandQuestion({ ...input, llm: replying('Sure! Here are some queries.') })).resolves.toEqual({
            scope: 'part',
            queries: ['why?', 'What does stress do to telomeres?'],
        });
    });

    it('falls back when the Provider fails, and still sees a summary request', async () => {
        const llm = { generate: jest.fn().mockRejectedValue(new ProviderError('down', 500)) };

        const understood = await understandQuestion({ ...input, llm, history: [], question: 'Tóm tắt bài này' });

        expect(understood).toEqual({ scope: 'whole', queries: ['Tóm tắt bài này'] });
    });

    it.each([401, 429])('passes on a %s, which the answer would hit too', async status => {
        const llm = { generate: jest.fn().mockRejectedValue(new ProviderError('no', status)) };

        await expect(understandQuestion({ ...input, llm })).rejects.toThrow('no');
    });
});
