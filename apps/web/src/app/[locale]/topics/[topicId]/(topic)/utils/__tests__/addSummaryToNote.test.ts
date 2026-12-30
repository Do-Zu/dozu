import { describe, expect, it, vi } from 'vitest';
import { addSummaryToNote } from '../addSummaryToNote.utils';

const add = (saved: unknown) => {
    const save = vi.fn().mockResolvedValue(saved);
    const onSaved = vi.fn();
    return {
        save,
        onSaved,
        done: addSummaryToNote({ topicId: 7, content: '<p>a</p>', summary: '<p>b</p>', save, onSaved }),
    };
};

describe('adding a generated summary to the note', () => {
    it('saves the summary after the note and then lets go of the preview', async () => {
        const { save, onSaved, done } = add({ content: '<p>a</p><p>b</p>' });
        await done;

        expect(save).toHaveBeenCalledWith({ topicId: 7, content: '<p>a</p><p>b</p>' });
        expect(onSaved).toHaveBeenCalledOnce();
    });

    it('keeps the preview when the save failed, which the save hook answers with null', async () => {
        const { onSaved, done } = add(null);
        await done;

        expect(onSaved).not.toHaveBeenCalled();
    });
});
