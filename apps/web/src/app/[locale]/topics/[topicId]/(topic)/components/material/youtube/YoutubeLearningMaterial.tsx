import { Fragment, useEffect, useRef } from 'react';
import TranscriptViewer from '../common/transcript/TranscriptViewer';
import YoutubePlayer from './YoutubePlayer';
import FloatingPlayer from '../common/FloatingPlayer';
import { useTopicWorkspace } from '../../../context/TopicWorkspaceContext';
import { isNilOrEmpty } from '@/utils';
import { ITranscriptSegment } from '../../../types';
import transcriptUtils from '../../../utils/transcript.utils';
import SelectMenu from '../SelectMenu';
import StuckButton from '../../board/StuckButton';
import { useLessonBoardOptional } from '../../../context/LessonBoardContext';
import { lineAtClock, rangeOfPassage } from '../../../utils/boardPassage.utils';

interface Props {
    videoId: string;
    content: ITranscriptSegment[];
}

export default function YoutubeLearningMaterial({ videoId, content }: Props) {
    const { contentTextOrigin, registerPlayer, seekTo } = useTopicWorkspace();
    const { selectingContentText } = useTopicWorkspace();
    const ref = useRef<HTMLDivElement | null>(null);
    const board = useLessonBoardOptional();
    const lines = board?.transcript;

    // the board works out its passage from these lines, wherever on the page the button is
    useEffect(() => {
        if (lines) lines.current = transcriptUtils.validateTranscript(content) ? content : [];
        return () => {
            if (lines) lines.current = [];
        };
    }, [content, lines]);

    // F2: the passage stays marked in the transcript while its board is open
    const phase = board?.state.phase ?? 'closed';
    const passage =
        phase === 'board'
            ? board?.state.board?.passage
            : phase === 'closed'
              ? undefined
              : board?.state.request?.passage;
    // an explanation that is told marks the line of the lesson the sentence being told comes from, and the passage when there is none
    const passageRange = passage && lines ? rangeOfPassage(lines.current, passage) : null;
    const lit =
        phase === 'explaining' && lines ? lineAtClock(lines.current, board?.state.explanation?.lit ?? '') : null;
    const marked = lit ?? passageRange;

    useEffect(() => {
        if (!isNilOrEmpty(content)) {
            if (transcriptUtils.validateTranscript(content)) {
                contentTextOrigin.current = content.map((segment) => segment.text).join(' ');
            }
        }
    }, [content]);

    function onSegmentClick(seconds: number) {
        if (selectingContentText) return;
        seekTo(seconds);
    }

    return (
        <div className="flex flex-col p-4 h-full">
            <FloatingPlayer>
                <YoutubePlayer videoId={videoId} onPlayerReady={registerPlayer} />
            </FloatingPlayer>
            <StuckButton />
            <Fragment>
                <SelectMenu refNode={ref} />
                <TranscriptViewer transcript={content} onSegmentClick={onSegmentClick} marked={marked} ref={ref} />
            </Fragment>
        </div>
    );
}
