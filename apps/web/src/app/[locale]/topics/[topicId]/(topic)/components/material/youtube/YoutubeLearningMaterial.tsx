import { Fragment, useEffect, useRef } from 'react';
import TranscriptViewer from '../common/transcript/TranscriptViewer';
import YoutubePlayer from './YoutubePlayer';
import { useTopicWorkspace } from '../../../context/TopicWorkspaceContext';
import { isNilOrEmpty } from '@/utils';
import { ITranscriptSegment } from '../../../types';
import transcriptUtils from '../../../utils/transcript.utils';
import SelectMenu from '../SelectMenu';

interface Props {
    videoId: string;
    content: ITranscriptSegment[];
}

export default function YoutubeLearningMaterial({ videoId, content }: Props) {
    const { contentTextOrigin, registerPlayer, seekTo } = useTopicWorkspace();
    const { selectingContentText } = useTopicWorkspace();
    const ref = useRef<HTMLDivElement | null>(null);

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
            <YoutubePlayer videoId={videoId} onPlayerReady={registerPlayer} />
            <Fragment>
                <SelectMenu refNode={ref} />
                <TranscriptViewer transcript={content} onSegmentClick={onSegmentClick} ref={ref} />
            </Fragment>
        </div>
    );
}
