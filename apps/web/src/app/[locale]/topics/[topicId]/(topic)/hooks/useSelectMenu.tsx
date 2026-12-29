import { useCallback, useMemo } from 'react';
import { useTopicWorkspace } from '../context/TopicWorkspaceContext';
import { IResponseFlashCardGenerate } from './useFlashCardWorkSpace';
import { useUpdateNoteAsync } from './useNote';
import noteService from '../service/note.service';
import toastHelper from '@/utils/toast.helper';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { METHOD_LEARNING } from '@/utils/constants/method';
import { FlashcardTabEnum } from '../components/flashcard/FlashcardContent';
import LoadingNode from '../components/common/LoadingNode';
import { useTranslations } from 'next-intl';
import { Layers, ListChecks, NotebookText } from 'lucide-react';
import Generate from '../components/generate/Generate';
import DefaultGenerateButton from '../components/generate/DefaultGenerateButton';

/** One row of the selection menu: every action in it looks the same. */
export const selectMenuRowClass =
    'h-10 w-full shrink-0 justify-start gap-2.5 rounded-lg px-2.5 text-sm font-medium focus-visible:bg-accent';

interface GenerateFlashcardsProps {
    content: string;
    onGenerateFlashcardsSuccess: (data: IResponseFlashCardGenerate[]) => void;
}

function GenerateFlashcards({ content, onGenerateFlashcardsSuccess }: GenerateFlashcardsProps) {
    const t = useTranslations('generate.selectMenu');
    return (
        <Generate
            trigger={(startGenerate) => (
                <Button
                    onClick={() => startGenerate(content)}
                    variant="ghost"
                    className={cn(selectMenuRowClass, 'min-w-0 flex-1')}
                >
                    <Layers className="size-4" />
                    {t('flashcards')}
                </Button>
            )}
            customGenerateTrigger={(startGenerate) => <DefaultGenerateButton onClick={() => startGenerate(content)} />}
            type={METHOD_LEARNING.FLASHCARD}
            registerNode={<LoadingNode title={t('generating')} />}
            generateNode={<LoadingNode title={t('generating')} />}
            customizeAsRowEnd
            onSuccess={onGenerateFlashcardsSuccess}
        />
    );
}

export default function useSelectMenu() {
    const {
        topicId,
        selectingContentText,
        setGeneratingFlashcards,
        setTab,
        setFlashcardTab,
        note,
        getContentReference,
    } = useTopicWorkspace();
    const t = useTranslations('generate.selectMenu');

    const getCleanedContent = useCallback(() => {
        return selectingContentText.replace(/\s+/g, ' ');
    }, [selectingContentText]);

    const onGenerateFlashcardsSuccess = useCallback(
        (data: IResponseFlashCardGenerate[]) => {
            setGeneratingFlashcards(data);
            setTab(METHOD_LEARNING.FLASHCARD);
            setFlashcardTab(FlashcardTabEnum.EDIT);
        },
        [setGeneratingFlashcards, setTab, setFlashcardTab],
    );

    const { updateNoteAsync, updateNoteLoading } = useUpdateNoteAsync();

    const onAddToNoteClick = useCallback(async () => {
        const reference = getContentReference();
        const cleanedContent = getCleanedContent();

        // Escape HTML special characters in content
        const escapeHtml = (text: string) =>
            text
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;');

        const escapedContent = escapeHtml(cleanedContent);

        // Create HTML with reference data embedded
        const htmlContent = reference
            ? `<p data-reference="${btoa(JSON.stringify(reference))}">${escapedContent}</p>`
            : `<p>${escapedContent}</p>`;

        // `note` stays null until the Note tab is opened, and saving replaces the whole note: read the saved one first
        let savedNote = note;
        if (!savedNote) {
            try {
                savedNote = await noteService.getNoteForTopic({ topicId });
            } catch (error) {
                toastHelper.showErrorMessage(error);
                return;
            }
        }

        // Append to existing content
        const currentContent = savedNote?.content || '';
        const newContent = currentContent ? `${currentContent}<p></p>${htmlContent}` : htmlContent;
        await updateNoteAsync({ topicId, content: newContent });
    }, [note, getCleanedContent, updateNoteAsync, topicId, getContentReference]);

    const GenerateFlashcardsComponent = useMemo(
        () => (
            <GenerateFlashcards
                content={getCleanedContent()}
                onGenerateFlashcardsSuccess={onGenerateFlashcardsSuccess}
            />
        ),
        [getCleanedContent, onGenerateFlashcardsSuccess],
    );

    const GenerateQuizComponent = useMemo(
        () => (
            <Button variant="ghost" className={selectMenuRowClass}>
                <ListChecks className="size-4" />
                {t('quiz')}
            </Button>
        ),
        [t],
    );

    const AddToNoteComponent = useMemo(
        () => (
            <Button
                variant="ghost"
                className={selectMenuRowClass}
                onClick={onAddToNoteClick}
            >
                {updateNoteLoading ? (
                    <LoadingNode title={t('saving')} />
                ) : (
                    <>
                        <NotebookText className="size-4" />
                        {t('addToNote')}
                    </>
                )}
            </Button>
        ),
        [onAddToNoteClick, updateNoteLoading, t],
    );

    return {
        generateFlashcards: GenerateFlashcardsComponent,
        generateQuiz: GenerateQuizComponent,
        addToNote: AddToNoteComponent,
    };
}
