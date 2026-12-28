import { useTranslations } from 'next-intl';
import { useLessonBoard } from '../context/LessonBoardContext';
import { useTopicWorkspace } from '../context/TopicWorkspaceContext';
import { EnumLearningMaterial } from '../types/learningMaterial.type';
import { formatVideoTime } from '../utils/chatMarkdown.utils';

/**
 * Where the lesson was paused when the learner got stuck, and the way back: a video goes there and stays paused, a PDF
 * goes to its page. The learner presses play themself.
 */
export function useBackToLesson() {
    const t = useTranslations('lessonBoard');
    const { state } = useLessonBoard();
    const { learningMaterial, seekToPaused, setPageNumber } = useTopicWorkspace();
    const at = state.pausedAt;
    const isPdf = learningMaterial?.type === EnumLearningMaterial.file;
    return {
        label: at === null ? '' : isPdf ? t('pageLabel', { page: at }) : formatVideoTime(at),
        go() {
            if (at === null) return;
            if (isPdf) setPageNumber(at);
            else seekToPaused(at);
        },
    };
}
