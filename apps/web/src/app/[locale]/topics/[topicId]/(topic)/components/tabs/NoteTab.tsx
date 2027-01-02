'use client';

import { useCallback, useEffect, useState } from 'react';
import RichTextEditor from '../note/RichTextEditor';
import useFetch from '@/hooks/useFetch';
import { INote, IUpdateNotePayload } from '../../types/note.type';
import noteService from '../../service/note.service';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import LoadingPage from '@/app/loading';
import DataStatus from '@/components/errors/DataStatus';
import toastHelper from '@/utils/toast.helper';
import { isNil } from '@/utils';
import { Button } from '@/components/ui/button';
import { useUpdateNoteAsync } from '../../hooks/useNote';
import { Loader2, Save } from 'lucide-react';
import { useNoteReferences } from '../../hooks/useNoteReferences';
import { useKeepTabMounted } from '../workspace/KeepAliveTab';

import '@/styles/_variables.scss';

export default function NoteTab() {
    const { topicId, tab, note, setNote } = useTopicWorkspace();
    useNoteReferences();

    const {
        data: fetchedNote,
        loading: fetchedNoteLoading,
        error: fetchedNoteError,
    } = useFetch<INote>(() => noteService.getNoteForTopic({ topicId }), { shouldRun: isNil(note) && tab === 'note' });

    useEffect(() => {
        if (fetchedNote) {
            setNote(fetchedNote);
        }
    }, [fetchedNote, setNote]);

    const [content, setContent] = useState<string>('');

    useEffect(() => {
        if (note) {
            setContent(note.content);
        }
    }, [note]);

    const { updateNoteAsync, updateNoteLoading } = useUpdateNoteAsync();

    const onSubmit = useCallback(
        async (content: string) => {
            if (note && content === note.content) {
                toastHelper.showSuccessMessage('Please edit your note before submitting.');
                return;
            }
            const payload: IUpdateNotePayload = { topicId, content };
            await updateNoteAsync(payload);
        },
        [note, topicId, updateNoteAsync],
    );

    // Another tab must not drop the edits that are not saved yet.
    useKeepTabMounted(content !== (note?.content ?? ''));

    if (fetchedNoteError) {
        return <DataStatus variant="error" />;
    }
    if (fetchedNoteLoading || (fetchedNote?.content && !content)) {
        return <LoadingPage />;
    }

    return (
        <div className="size-full flex-col gap-4 pb-10 pr-6">
            <div className="flex h-full flex-col gap-4">
                <div className="flex justify-end">
                    <Button
                        variant="outline"
                        size="icon"
                        onClick={() => onSubmit(content)}
                        disabled={updateNoteLoading}
                    >
                        {updateNoteLoading ? <Loader2 className="size-5 animate-spin" /> : <Save />}
                    </Button>
                </div>
                <RichTextEditor key="main_content" content={content} onContentChange={(content) => setContent(content)} />
            </div>
        </div>
    );
}
