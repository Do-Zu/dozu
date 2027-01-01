import { describe, expect, it, vi } from 'vitest';
import { lessonColumn, START } from '@/components/whiteboard-player/lessonColumn';
import type { Phase } from '@/components/whiteboard-player/engine';
import { onlyWhenChanged } from '../explainSignals.utils';

describe('what the explaining player tells the lesson page', () => {
    it('tells a value once, and again when it changes', () => {
        const send = vi.fn();
        const tell = onlyWhenChanged<string>(send);
        tell('telling');
        tell('telling');
        tell('ended');
        tell('telling');
        expect(send.mock.calls.map((c) => c[0])).toEqual(['telling', 'ended', 'telling']);
    });

    it('tells an empty value too when it is the first', () => {
        const send = vi.fn();
        onlyWhenChanged<string>(send)('');
        expect(send).toHaveBeenCalledTimes(1);
    });

    it('starts again for a new notifier: a new explanation tells its first phase', () => {
        const send = vi.fn();
        onlyWhenChanged<string>(send)('ready');
        onlyWhenChanged<string>(send)('ready');
        expect(send).toHaveBeenCalledTimes(2);
    });

    it('leaves the lesson shown after the learner asked for it in the whole picture, when the player runs its effect again', () => {
        let column = START;
        const fold = (phase: Phase) => (column = lessonColumn(column, { type: 'phase', phase }));
        const tell = onlyWhenChanged<Phase>(fold);
        tell('telling');
        tell('whole');
        expect(column.hidden).toBe(true);
        column = lessonColumn(column, { type: 'toggle' }); // "Show lesson"
        expect(column.hidden).toBe(false);
        tell('whole'); // a re-render gives the player new callbacks, its effect runs again with the same phase
        expect(column.hidden).toBe(false);
    });

    it('does not pause the video again for the same lit line', () => {
        const pause = vi.fn();
        const tell = onlyWhenChanged<string>((at) => at && pause());
        tell('04:26');
        tell('04:26');
        expect(pause).toHaveBeenCalledTimes(1);
        tell('04:40');
        expect(pause).toHaveBeenCalledTimes(2);
    });
});
