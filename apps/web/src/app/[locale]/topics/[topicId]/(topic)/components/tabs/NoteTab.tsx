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
import { Loader2, PictureInPicture2, Save } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import NoteMoments from '../note/NoteMoments';
import { useKeepTabMounted } from '../workspace/KeepAliveTab';

import '@/styles/_variables.scss';

export default function NoteTab() {
    const { topicId, tab, note, setNote, learningMaterial, isPipMode, setIsPipMode } = useTopicWorkspace();
    const t = useTranslations('topic.workspace.note');
    // only a video can float; a PDF has none, and audio has nothing to watch
    const canFloat =
        learningMaterial?.type === 'youtube' ||
        (learningMaterial?.type === 'media' && learningMaterial.file.type.includes('video'));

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
        <div className={cn('size-full flex-col gap-4 pb-10 pr-6', isPipMode && 'pt-4')}>
            {/* in PiP mode the page grows with the note and scrolls as a whole */}
            <div className={cn('flex flex-col gap-4', isPipMode ? 'min-h-full' : 'h-full')}>
                <div className="flex items-center justify-between gap-3">
                    <h2 className="text-lg font-semibold">{isPipMode ? t('pipTitle') : t('title')}</h2>
                    <div className="flex gap-2">
                        {canFloat && !isPipMode && (
                            <Button variant="outline" onClick={() => setIsPipMode(true)}>
                                <PictureInPicture2 className="mr-2 size-4" />
                                {t('pip')}
                            </Button>
                        )}
                        <Button
                            variant="outline"
                            size="icon"
                            onClick={() => onSubmit(content)}
                            disabled={updateNoteLoading}
                            aria-label={t('save')}
                        >
                            {updateNoteLoading ? <Loader2 className="size-5 animate-spin" /> : <Save />}
                        </Button>
                        {isPipMode && (
                            <Button variant="outline" onClick={() => setIsPipMode(false)}>
                                {t('exit')}
                            </Button>
                        )}
                    </div>
                </div>
                <div className={cn('flex flex-1 justify-center gap-7', !isPipMode && 'min-h-0')}>
                    {isPipMode && <NoteMoments content={content} />}
                    {/* room under the last line, so that it can be scrolled clear of the floating video */}
                    <div className={cn('min-w-0 flex-1', isPipMode && 'max-w-3xl pb-80')}>
                        <RichTextEditor
                            key="main_content"
                            content={content}
                            onContentChange={(content) => setContent(content)}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
}
