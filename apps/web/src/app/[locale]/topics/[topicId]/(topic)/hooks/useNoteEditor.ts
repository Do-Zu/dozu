import { useCallback } from 'react';
import toastHelper from '@/utils/toast.helper';
import { useTopicWorkspace } from '../context/TopicWorkspaceContext';
import { useUpdateNoteAsync } from './useNote';

/** The text of the note and how to save it, for the Note tab and the floating window. */
export function useNoteEditor() {
    const { topicId, note, noteDraft, setNoteDraft } = useTopicWorkspace();
    const { updateNoteAsync, updateNoteLoading } = useUpdateNoteAsync();
    const content = noteDraft ?? note?.content ?? '';

    const save = useCallback(async () => {
        if (note && content === note.content) {
            toastHelper.showSuccessMessage('Please edit your note before submitting.');
            return;
        }
        await updateNoteAsync({ topicId, content });
    }, [note, content, topicId, updateNoteAsync]);

    return { content, setContent: setNoteDraft, save, saving: updateNoteLoading };
}
