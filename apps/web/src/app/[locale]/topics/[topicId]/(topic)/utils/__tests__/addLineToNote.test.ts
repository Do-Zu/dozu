import { describe, expect, it, vi } from 'vitest';
import { addLineToNote } from '../addLineToNote.utils';

const saved = { noteId: 1, topicId: 7, userId: 1, content: '<p>saved</p>' };

function setup(given: { draft?: string; note?: typeof saved; load?: () => Promise<typeof saved | null> }) {
    const save = vi.fn(async () => null);
    const load = vi.fn(given.load ?? (async () => saved));
    const add = () =>
        addLineToNote({
            topicId: 7,
            line: '<p>new</p>',
            draft: given.draft ?? null,
            note: given.note ?? null,
            load,
            save,
        });
    return { add, load, save };
}

describe('adding a line to the note', () => {
    it('keeps the saved note when the note has not been opened yet', async () => {
        const { add, save } = setup({});
        await add();
        expect(save).toHaveBeenCalledWith({ topicId: 7, content: '<p>saved</p><p></p><p>new</p>' });
    });

    it('is the whole note when none was saved before', async () => {
        const { add, save } = setup({ load: async () => null });
        await add();
        expect(save).toHaveBeenCalledWith({ topicId: 7, content: '<p>new</p>' });
    });

    it('saves nothing when the saved note cannot be loaded', async () => {
        const { add, save } = setup({
            load: async () => {
                throw new Error('offline');
            },
        });
        await expect(add()).rejects.toThrow('offline');
        expect(save).not.toHaveBeenCalled();
    });

    it('joins the text being typed, or else the note on screen, without loading', async () => {
        const typed = setup({ draft: '<p>typed</p>', note: saved });
        await typed.add();
        expect(typed.save).toHaveBeenCalledWith({ topicId: 7, content: '<p>typed</p><p></p><p>new</p>' });

        const shown = setup({ note: saved });
        await shown.add();
        expect(shown.save).toHaveBeenCalledWith({ topicId: 7, content: '<p>saved</p><p></p><p>new</p>' });
        expect(shown.load).not.toHaveBeenCalled();
    });
});
