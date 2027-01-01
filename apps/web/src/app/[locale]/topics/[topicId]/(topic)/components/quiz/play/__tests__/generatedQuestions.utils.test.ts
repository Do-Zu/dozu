import { beforeEach, describe, expect, it, vi } from 'vitest';
import { postRequest } from '@/api/api';
import { mapGeneratedToQuestions, saveGeneratedQuestions } from '../generatedQuestions.utils';
import { IGeneratedQuizItem } from '@/app/[locale]/question/types/question.type';

vi.mock('@/api/api', () => ({ postRequest: vi.fn() }));

const item = (patch: Partial<IGeneratedQuizItem> = {}): IGeneratedQuizItem => ({
    q: 'Capital of France?',
    o: ['Rome', 'Paris'],
    idx: 1,
    type: 'Multiple Choice',
    hint: 'a hint',
    explain: 'because',
    ...patch,
});

beforeEach(() => void vi.resetAllMocks());

describe('generated questions', () => {
    it('become editor questions with four choices', () => {
        expect(mapGeneratedToQuestions([item()])).toEqual([
            {
                id: 0,
                questionText: 'Capital of France?',
                choices: ['Rome', 'Paris', '', ''],
                correctIndex: 1,
                questionType: 'Multiple Choice',
                hint: 'a hint',
                explain: 'because',
            },
        ]);
    });

    it.each([
        ['the answer is the fifth option', { o: ['w1', 'w2', 'w3', 'w4', 'RIGHT'], idx: 4 }],
        ['there are more than four options', { o: ['RIGHT', 'w1', 'w2', 'w3', 'w4'], idx: 0 }],
        ['the index is past the options', { idx: 9 }],
        ['the index is negative', { idx: -1 }],
        ['the index is not a whole number', { idx: 0.5 }],
        ['there is no index', { idx: undefined }],
        ['there are no options', { o: undefined }],
    ] as Array<[string, Partial<IGeneratedQuizItem>]>)(
        'are dropped, never given another answer, when %s',
        (_, patch) => {
            const mapped = mapGeneratedToQuestions([item(patch), item({ q: 'Kept?' })]);

            expect(mapped).toEqual([expect.objectContaining({ id: 0, questionText: 'Kept?', correctIndex: 1 })]);
        },
    );

    it('are saved the way the editor saves them', async () => {
        await expect(saveGeneratedQuestions(7, [item({ q: '  Capital of France? ' })])).resolves.toBe(1);

        expect(postRequest).toHaveBeenCalledWith('/questions/batch?topicId=7', {
            insert: [
                {
                    questionText: 'Capital of France?',
                    choices: ['Rome', 'Paris', '', ''],
                    correctIndex: 1,
                    questionType: 'Multiple Choice',
                    hint: 'a hint',
                    explain: 'because',
                },
            ],
            update: [],
            delete: [],
        });
    });

    it('leave out what stopping early left unanswerable', async () => {
        const items = [
            item(),
            item({ q: '' }),
            item({ o: ['', 'Paris'], idx: 0 }),
            { q: 'Only a question so far' } as IGeneratedQuizItem,
        ];

        await expect(saveGeneratedQuestions(7, items)).resolves.toBe(1);
    });

    it('post nothing when none can be saved', async () => {
        await expect(saveGeneratedQuestions(7, [item({ q: '' })])).resolves.toBe(0);

        expect(postRequest).not.toHaveBeenCalled();
    });
});
