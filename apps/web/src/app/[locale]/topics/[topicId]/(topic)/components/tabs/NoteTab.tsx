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
import { METHOD_LEARNING } from '@/utils/constants/method';
import { Button } from '@/components/ui/button';
import { useUpdateNoteAsync } from '../../hooks/useNote';
import { Loader2, RotateCw, Save, Square } from 'lucide-react';
import { useTranslations } from 'next-intl';
import useGenerateStream from '@/hooks/generate/useGenerateStream';
import { useNoteReferences } from '../../hooks/useNoteReferences';
import { addSummaryToNote } from '../../utils/addSummaryToNote.utils';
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
    const [generatedSummary, setGeneratedSummary] = useState<string>('');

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

    const onAddSummaryToNote = (summary: string) =>
        addSummaryToNote({ topicId, content, summary, save: updateNoteAsync, onSaved: () => setGeneratedSummary('') });

    const { contentTextOrigin } = useTopicWorkspace();

    const tStream = useTranslations('generate.stream');

    // The summary is HTML text, not JSON: the hook hands it over as it is, and `onChunk` gives the text so far.
    const { isGenerating, status, execute, stop, retry } = useGenerateStream<string>({
        onChunk(_delta, text) {
            setGeneratedSummary(text);
        },
        onSuccess() {
            toastHelper.showSuccessMessage('Generate short summary successfully');
        },
    });

    const onGenerateClick = async () => {
        setGeneratedSummary('');
        await execute({ content: contentTextOrigin.current, type: METHOD_LEARNING.SHORT_SUMMARY });
    };

    const onRetryClick = async () => {
        setGeneratedSummary('');
        await retry();
    };

    // Another tab must not cancel the summary being written, or drop it or the edits that are not saved yet.
    useKeepTabMounted(isGenerating || generatedSummary !== '' || content !== (note?.content ?? ''));

    if (fetchedNoteError) {
        return <DataStatus variant="error" />;
    }
    if (fetchedNoteLoading || (fetchedNote?.content && !content)) {
        return <LoadingPage />;
    }

    return (
        <div className="size-full flex-col gap-4 pb-10 pr-6">
            {generatedSummary.length > 0 ? null : (
                <div className="flex flex-row items-center justify-center gap-4 pt-8">
                    <div className="bg-background text-muted-foreground shadow-sm">
                        Create a brief summary based on your inputted content
                    </div>

                    {isGenerating ? (
                        <>
                            <Loader2 className="size-5 animate-spin" />
                            <Button variant="outline" className="rounded-lg" onClick={stop}>
                                <Square className="mr-2 size-4" />
                                {tStream('stop')}
                            </Button>
                        </>
                    ) : (
                        <Button className="rounded-lg" onClick={onGenerateClick}>
                            {status === 'error' || status === 'stopped' ? tStream('retry') : 'Generate'}
                        </Button>
                    )}
                </div>
            )}

            {generatedSummary.length > 0 ? (
                <div className="flex h-full flex-col gap-4">
                    <div className="flex items-center justify-between">
                        <div className="text-xl font-bold">Summary Preview</div>
                        <div className="flex items-center gap-2">
                            {isGenerating && (
                                <Button variant="outline" onClick={stop}>
                                    <Square className="mr-2 size-4" />
                                    {tStream('stop')}
                                </Button>
                            )}
                            {(status === 'error' || status === 'stopped') && (
                                <Button variant="outline" onClick={onRetryClick}>
                                    <RotateCw className="mr-2 size-4" />
                                    {tStream('retry')}
                                </Button>
                            )}
                            <Button
                                variant="outline"
                                size="icon"
                                onClick={() => onAddSummaryToNote(generatedSummary)}
                                hidden={isGenerating}
                                disabled={updateNoteLoading}
                            >
                                {updateNoteLoading ? <Loader2 className="size-5 animate-spin" /> : <Save />}
                            </Button>
                        </div>
                    </div>
                    <RichTextEditor
                        key="generated_summary"
                        content={generatedSummary}
                        onContentChange={(content) => setGeneratedSummary(content)}
                        isGenerating={isGenerating}
                        className="pb-10"
                    />
                </div>
            ) : (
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
                    <RichTextEditor
                        key="main_content"
                        content={content}
                        onContentChange={(content) => setContent(content)}
                    />
                </div>
            )}
        </div>
    );
}
