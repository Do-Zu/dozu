import { TranscriptSegment, VideoInfo } from '../stores/features/contentExtractionSlice';

export type YoutubeResourcePayload = {
    url: string;
    videoInfo: VideoInfo | null;
    segments: TranscriptSegment[];
    content: string | null;
    lengthContent: number;
    wordCount: number;
};

export type WebsiteResourcePayload = {
    url: string;
    content: string;
};

export type TextResourcePayload = {
    content: string;
};
