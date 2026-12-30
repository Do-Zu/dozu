import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryMatchProvider, useMemoryMatch } from '../memory-match/context/MemoryMatchContext';
import { BatchManager } from '../memory-match/utils/BatchManager';
import { renderContext } from './renderContext';

vi.mock('@/hooks/useFetch', () => {
    const cards = [1, 2, 3].map((id) => ({ flashcardId: id, topicId: 7, front: `front ${id}`, back: `back ${id}` }));
    const topic = { topicId: 7, name: 'Cells' };
    return {
        default: (url: string) => ({
            data: url.endsWith('/flashcards') ? cards : topic,
            loading: false,
            error: null,
        }),
    };
});

beforeEach(() => {
    vi.useFakeTimers();
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => void stored.set(key, value),
        removeItem: (key: string) => void stored.delete(key),
    });
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

const play = () => {
    const game = renderContext(MemoryMatchProvider, useMemoryMatch, '7');
    act(() => game.current.startGame());
    return game;
};
type Game = ReturnType<typeof play>;

const flip = (game: Game, id: string) => act(() => game.current.flipCard(id));

const finishPerfectly = (game: Game) => {
    for (const id of [1, 2, 3]) {
        flip(game, `pair-${id}-front`);
        flip(game, `pair-${id}-back`);
    }
    act(() => void vi.advanceTimersByTime(500));
};

describe('a Memory Match game', () => {
    it('counts one move for each pair of cards turned over, and 100% for a perfect game', () => {
        const game = play();
        finishPerfectly(game);

        expect(game.current.gameStatus).toBe('completed');
        expect(game.current.stats).toMatchObject({ moves: 3, matches: 3, accuracy: 100 });
        game.unmount();
    });

    it('counts a miss as one move', () => {
        const game = play();
        flip(game, 'pair-1-front');
        flip(game, 'pair-2-back');
        act(() => void vi.advanceTimersByTime(1000));
        finishPerfectly(game);

        expect(game.current.stats).toMatchObject({ moves: 4, matches: 3, accuracy: 75 });
        game.unmount();
    });

    it('saves the progress of the finished batch once', () => {
        const game = play();
        finishPerfectly(game);

        const saved = BatchManager.getBatchProgress(7);
        expect(saved.completedBatches).toHaveLength(1);
        expect(saved.overallStats).toMatchObject({ totalGamesCompleted: 1, averageAccuracy: 100 });
        expect([...saved.cardProgress.keys()].sort()).toEqual([1, 2, 3]);
        expect(game.current.gameStatus).toBe('completed');
        game.unmount();
    });

    it('adds the next game to the saved progress after Play again', () => {
        const game = play();
        finishPerfectly(game);
        act(() => game.current.resetGame());
        act(() => game.current.startGame());
        finishPerfectly(game);

        const saved = BatchManager.getBatchProgress(7);
        expect(saved.overallStats.totalGamesCompleted).toBe(2);
        expect(saved.cardProgress.get(1)?.timesPlayed).toBe(2);
        game.unmount();
    });
});
