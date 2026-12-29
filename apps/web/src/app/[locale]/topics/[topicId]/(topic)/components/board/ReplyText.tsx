'use client';

import { useTranslations } from 'next-intl';
import { useLessonBoard } from '../../context/LessonBoardContext';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { splitReply } from '../../utils/boardReply.utils';
import ChatMarkdown from '../chat/ChatMarkdown';

/**
 * A reply of the tutor, as text and never as HTML. Places are buttons that go to that place of the lesson.
 * What is general knowledge says so in words ("not from this lesson"), not only in colour. A mark of a part, or of the
 * button that shows the answer, is never shown.
 */
export default function ReplyText({ text }: { text: string }) {
    const t = useTranslations('lessonBoard.ask');
    const { state } = useLessonBoard();
    const { seekToPaused, setPageNumber } = useTopicWorkspace();
    const sourceKind = state.board?.passage.kind ?? null;

    return (
        <div className="space-y-2 break-words">
            {splitReply(text).map((segment, i) =>
                segment.general ? (
                    <div key={i} className="space-y-0.5 text-muted-foreground">
                        <p className="text-xs">{t('general')}</p>
                        <ChatMarkdown text={segment.text} sourceKind={sourceKind} onSeek={seekToPaused} onGoToPage={setPageNumber} />
                    </div>
                ) : (
                    <ChatMarkdown key={i} text={segment.text} sourceKind={sourceKind} onSeek={seekToPaused} onGoToPage={setPageNumber} />
                ),
            )}
        </div>
    );
}
