import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { INote } from '../../types/note.type';
import useSelectMenu from '../useSelectMenu';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), putRequest: vi.fn() }));
const toast = vi.hoisted(() => ({ showErrorMessage: vi.fn(), showSuccessMessage: vi.fn() }));
const workspace = vi.hoisted(() => ({ note: null as unknown, setNote: vi.fn() }));

vi.mock('@/api/api', () => api);
vi.mock('@/utils/toast.helper', () => ({ default: toast }));
vi.mock('../../context/TopicWorkspaceContext', () => ({
    useTopicWorkspace: () => ({
        topicId: 7,
        note: workspace.note,
        setNote: workspace.setNote,
        selectingContentText: 'selected words',
        getContentReference: () => null,
    }),
}));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
// the menu's other rows are not under test, and pull in the whole workspace
// eslint-disable-next-line @typescript-eslint/naming-convention -- the module's own export name
vi.mock('../../components/flashcard/FlashcardContent', () => ({ FlashcardTabEnum: {} }));
vi.mock('../../components/generate/Generate', () => ({ default: () => null }));
vi.mock('../../components/generate/DefaultGenerateButton', () => ({ default: () => null }));
vi.mock('../../components/common/LoadingNode', () => ({ default: () => null }));

const SAVED = '<p>what I wrote yesterday</p>';

const serverHas = (note: Partial<INote> | null) => api.getRequest.mockResolvedValue({ status: 'success', data: note });

/** Renders the hook as the selection menu does, and presses its "Add to note" row. */
async function pressAddToNote() {
    let row: ReactElement<{ onClick: () => Promise<void> }> | undefined;
    function Probe() {
        row = useSelectMenu().addToNote as typeof row;
        return null;
    }
    renderToStaticMarkup(createElement(Probe));
    await row!.props.onClick();
}

const savedContent = () => api.putRequest.mock.calls.map(([, body]) => (body as { content: string }).content);

describe('"Add to note" from a selection', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        workspace.note = null;
        api.putRequest.mockResolvedValue({ status: 'success', data: { content: '' } });
    });

    it('appends to the saved note when the Note tab has not loaded it yet', async () => {
        serverHas({ content: SAVED });

        await pressAddToNote();

        expect(savedContent()).toEqual([`${SAVED}<p></p><p>selected words</p>`]);
        expect(api.getRequest).toHaveBeenCalledWith('/topics/7/notes');
    });

    it('starts the note with the selection when none is saved', async () => {
        serverHas(null);

        await pressAddToNote();

        expect(savedContent()).toEqual(['<p>selected words</p>']);
    });

    it('saves nothing, and says why, when the saved note cannot be read', async () => {
        const failure = new Error('Local Service is starting');
        api.getRequest.mockRejectedValue(failure);

        await pressAddToNote();

        expect(api.putRequest).not.toHaveBeenCalled();
        expect(toast.showErrorMessage).toHaveBeenCalledWith(failure);
    });

    it('appends to a note that is already loaded without reading it again', async () => {
        workspace.note = { content: SAVED };

        await pressAddToNote();

        expect(api.getRequest).not.toHaveBeenCalled();
        expect(savedContent()).toEqual([`${SAVED}<p></p><p>selected words</p>`]);
    });
});
