import type { INote, IUpdateNotePayload } from '../types/note.type';

/**
 * Saves a generated summary at the end of the note. `onSaved` drops the preview, so it runs only once the summary is
 * stored: a failed save resolves with `null`, and the preview is then the only copy of what was generated.
 */
export async function addSummaryToNote({
    topicId,
    content,
    summary,
    save,
    onSaved,
}: {
    topicId: number;
    content: string;
    summary: string;
    save: (payload: IUpdateNotePayload) => Promise<INote | null>;
    onSaved: () => void;
}) {
    const saved = await save({ topicId, content: content.concat(summary) });
    if (saved) onSaved();
}
