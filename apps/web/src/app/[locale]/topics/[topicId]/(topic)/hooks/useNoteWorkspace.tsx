import { useEffect, useState } from 'react';
import { INote } from '../types/note.type';

export default function useNoteWorkspace() {
    const [note, setNote] = useState<INote | null>(null);
    // kept here and not in the Note tab: the tab and the floating window edit the same text
    const [noteDraft, setNoteDraft] = useState<string | null>(null);

    // a note that was saved or loaded replaces what was typed
    useEffect(() => setNoteDraft(null), [note]);

    return { note, setNote, noteDraft, setNoteDraft };
}
