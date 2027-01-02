import type { INote, IUpdateNotePayload } from '../types/note.type';

/**
 * Saves a line at the end of the note. A save replaces the whole note, so the line is joined to what is already there: the
 * text being typed, the note on screen, or, while the note has not been opened, the saved one, loaded first. If it cannot be
 * loaded, `load` throws and nothing is saved.
 */
export async function addLineToNote({
    topicId,
    line,
    draft,
    note,
    load,
    save,
}: {
    topicId: number;
    line: string;
    draft: string | null;
    note: INote | null;
    load: (args: { topicId: number }) => Promise<INote | null | undefined>;
    save: (payload: IUpdateNotePayload) => Promise<unknown>;
}) {
    const current = draft ?? (note ?? (await load({ topicId })))?.content ?? '';
    await save({ topicId, content: current ? `${current}<p></p>${line}` : line });
}
