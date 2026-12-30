import Generate from '../../generate/Generate';
import { useTopicWorkspace } from '../../../context/TopicWorkspaceContext';
import { IResponseFlashCardGenerate } from '../../../hooks/useFlashCardWorkSpace';
import { FlashcardTabEnum } from '../FlashcardContent';
import { METHOD_LEARNING } from '@/utils/constants/method';
import FlashcardStreamPreview from './FlashcardStreamPreview';
import { useTabShown } from '../../workspace/KeepAliveTab';

export default function GenerateFlashcards({ message }: { message?: string }) {
    const { setGeneratingFlashcards, setFlashcardTab, setTab } = useTopicWorkspace();
    const shown = useTabShown();

    return (
        <div className="flex flex-col gap-2">
            <Generate
                type="flashcard"
                previewComponent={(raw) => <FlashcardStreamPreview raw={raw} />}
                onSuccess={(data: IResponseFlashCardGenerate[]) => {
                    // a Learner who has moved on is not pulled back; the cards wait in the flashcard editor
                    if (shown) setTab(METHOD_LEARNING.FLASHCARD);
                    setFlashcardTab(FlashcardTabEnum.EDIT);
                    setGeneratingFlashcards(data);
                }}
            />
            {message ? <div className="flex items-center justify-center px-8 text-center">{message}</div> : null}
        </div>
    );
}
