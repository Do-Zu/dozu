'use client';

import { useEffect } from 'react';
import RichTextEditor from '../note/RichTextEditor';
import useFetch from '@/hooks/useFetch';
import { INote } from '../../types/note.type';
import noteService from '../../service/note.service';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import LoadingPage from '@/app/loading';
import DataStatus from '@/components/errors/DataStatus';
import { isNil } from '@/utils';
import { Button } from '@/components/ui/button';
import { useNoteEditor } from '../../hooks/useNoteEditor';
import { Loader2, PictureInPicture2, Save } from 'lucide-react';
import { useTranslations } from 'next-intl';

import '@/styles/_variables.scss';

export default function NoteTab() {
    const { topicId, tab, note, setNote, isPipMode, setIsPipMode } = useTopicWorkspace();
    const t = useTranslations('topic.workspace.note');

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

    const { content, setContent, save, saving } = useNoteEditor();

    if (fetchedNoteError) {
        return <DataStatus variant="error" />;
    }
    if (fetchedNoteLoading || (fetchedNote?.content && !note)) {
        return <LoadingPage />;
    }

    // one editor at a time: while the note floats, it is not drawn here
    if (isPipMode) {
        return (
            <div className="flex flex-col items-center gap-3 pt-10 text-center">
                <PictureInPicture2 className="size-8 text-muted-foreground" />
                <p className="text-muted-foreground">{t('floating')}</p>
                <Button variant="outline" onClick={() => setIsPipMode(false)}>
                    {t('dock')}
                </Button>
            </div>
        );
    }

    return (
        <div className="size-full flex-col gap-4 pb-10 pr-6">
            <div className="flex h-full flex-col gap-4">
                <div className="flex items-center justify-between gap-3">
                    <h2 className="text-lg font-semibold">{t('title')}</h2>
                    <div className="flex gap-2">
                        <Button variant="outline" onClick={() => setIsPipMode(true)}>
                            <PictureInPicture2 className="mr-2 size-4" />
                            {t('pip')}
                        </Button>
                        <Button variant="outline" size="icon" onClick={save} disabled={saving} aria-label={t('save')}>
                            {saving ? <Loader2 className="size-5 animate-spin" /> : <Save />}
                        </Button>
                    </div>
                </div>
                <RichTextEditor key="main_content" content={content} onContentChange={setContent} />
            </div>
        </div>
    );
}
