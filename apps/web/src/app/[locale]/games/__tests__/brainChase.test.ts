import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrainChaseProvider, useBrainChase } from '../brain-chase/context/brainChaseContext';
import { renderContext } from './renderContext';

const server = vi.hoisted(() => ({ cards: [] as { flashcardId: number; front: string; back: string }[] }));

vi.mock('@/hooks/useFetch', () => {
    const topic = { topicId: 7, name: 'Cells' };
    return {
        default: (url: string) => ({
            data: url.endsWith('/flashcards') ? server.cards : topic,
            loading: false,
            error: null,
        }),
    };
});

const card = (flashcardId: number) => ({ flashcardId, front: `front ${flashcardId}`, back: `back ${flashcardId}` });
const play = () => renderContext(BrainChaseProvider, useBrainChase, '7');

afterEach(() => void vi.unstubAllGlobals());

describe('Brain Chase questions', () => {
    it('asks nothing in a lesson with no cards', () => {
        server.cards = [];
        const game = play();

        expect(game.current.questions).toEqual([]);
        expect(game.current.currentQuestion).toBe('');
        game.unmount();
    });

    it('still asks the lesson cards after a restart with shuffle off', () => {
        server.cards = [card(1), card(2), card(3)];
        const game = play();

        act(() => game.current.updateSettings({ ...game.current.settings, shuffleQuestions: false }));
        act(() => game.current.startGame());
        act(() => game.current.handleShuffledQuestionGame());

        expect(game.current.questions?.map((q) => q.question)).toEqual(['front 1', 'front 2', 'front 3']);
        game.unmount();
    });
});
