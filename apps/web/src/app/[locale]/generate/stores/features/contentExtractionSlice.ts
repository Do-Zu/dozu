import axios from 'axios';
import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { EXTRACTION_TAB, ExtractionTab, ResourceContentType, RESOURCE_CONTENT_TYPE } from '../../constants/resource';
import { safeDestructure } from '@/utils';
import { transcriptErrorMessage } from '../../../home/components/actions/helper/helper';
import { resourceService } from '../../../home/components/actions/services/contentCreation.service';
import { IYoutubeCaptionSegment } from '../../../home/components/actions/types/resource.type';

export const BASE_API_EXTRACT_WEBSITE = '/api/website-content';

interface IEmbedVideoInfo {
    iframe_url: string;
    flash_url: string;
    flash_secure_url: string;
    width: number;
    height: number;
}
export interface VideoInfo {
    title: string;
    thumbnailUrl?: string;
    videoId?: string;
    duration?: number;
    embed?: IEmbedVideoInfo;
}

/** A caption line as the Local Service returns it; saving a video needs these fields as well. */
export interface TranscriptSegment extends IYoutubeCaptionSegment {
    startTime: number;
    duration: number;
}

export interface ContentExtractionState {
    inputUrl: string;
    extractedContent: string;
    isLoading: boolean;
    error: string | null;
    videoInfo: VideoInfo | null;
    contentType: ResourceContentType | null;
    activeTab: ExtractionTab;
    textContent: string;
    transcriptSegments: TranscriptSegment[];
}

const initialState: ContentExtractionState = {
    inputUrl: '',
    extractedContent: '',
    isLoading: false,
    error: null,
    videoInfo: null,
    contentType: null,
    activeTab: EXTRACTION_TAB.URL,
    textContent: '',
    transcriptSegments: [],
};

// Extract YouTube video ID from various YouTube URL formats
export const extractYouTubeVideoId = (url: string): string | null => {
    const patterns = [
        /(?:https?:\/\/)?(?:www\.)?youtube\.com\/watch\?v=([^&]+)/i,
        /(?:https?:\/\/)?(?:www\.)?youtu\.be\/([^?]+)/i,
        /(?:https?:\/\/)?(?:www\.)?youtube\.com\/embed\/([^?]+)/i,
        /(?:https?:\/\/)?(?:www\.)?youtube\.com\/v\/([^?]+)/i,
    ];

    for (const pattern of patterns) {
        const match = url.match(pattern);
        if (match && match[1]) {
            return match[1];
        }
    }

    return null;
};

// Async thunks for API calls
export const extractYouTubeTranscript = createAsyncThunk(
    'contentExtraction/extractYouTubeTranscript',
    async (videoId: string, { rejectWithValue }) => {
        try {
            // the same Local Service route, and the same mapping, as the home page's Paste dialog
            const video = await resourceService.handleGetInfoVideo({
                pastedUrl: `https://www.youtube.com/watch?v=${videoId}`,
            });

            return {
                transcript: video.content ?? '',
                transcriptSegments: video.segments.map((segment) => ({
                    ...segment,
                    startTime: segment.startSecond,
                    duration: segment.duration ?? 0,
                })),
                metadata: video.videoInfo,
            };
        } catch (error) {
            return rejectWithValue(transcriptErrorMessage(error));
        }
    },
);

export const extractWebsiteContent = createAsyncThunk(
    'contentExtraction/extractWebsiteContent',
    async (url: string, { rejectWithValue }) => {
        try {
            // Validate URL format
            let validUrl = url;

            if (!/^https?:\/\//i.test(url)) {
                validUrl = `https://${url}`;
            }

            const response = await axios.post(BASE_API_EXTRACT_WEBSITE, { url: validUrl });

            const { html } = safeDestructure(response.data, { html: '' });

            return html;
        } catch {
            return rejectWithValue('Failed to extract content. Please check the URL and try again.');
        }
    },
);

// Create the slice
const contentExtractionSlice = createSlice({
    name: 'contentExtraction',
    initialState,
    reducers: {
        setInputUrl: (state, action: PayloadAction<string>) => {
            state.inputUrl = action.payload;
        },

        setActiveTab: (state, action: PayloadAction<ExtractionTab>) => {
            state.activeTab = action.payload;
        },
        setTextContent: (state, action: PayloadAction<string>) => {
            state.textContent = action.payload;
        },
        setExtractionContent: (state, action: PayloadAction<string>) => {
            state.extractedContent = action.payload;
        },
        setContentType: (state, action: PayloadAction<ResourceContentType>) => {
            state.contentType = action.payload;
        },
        resetExtractionState: (state) => {
            state.extractedContent = '';
            state.inputUrl = '';
            state.error = null;
            state.isLoading = false;
            state.activeTab = EXTRACTION_TAB.URL;
            state.videoInfo = null;
            state.contentType = null;
            state.textContent = '';
            state.transcriptSegments = [];
        },
    },
    extraReducers: (builder) => {
        builder
            // YouTube transcript extraction
            .addCase(extractYouTubeTranscript.pending, (state) => {
                state.isLoading = true;
                state.error = null;
            })
            .addCase(extractYouTubeTranscript.fulfilled, (state, action) => {
                state.isLoading = false;
                state.extractedContent = action.payload.transcript;
                state.videoInfo = action.payload.metadata;
                state.contentType = RESOURCE_CONTENT_TYPE.YOUTUBE;
                state.transcriptSegments = action.payload.transcriptSegments;
            })
            .addCase(extractYouTubeTranscript.rejected, (state, action) => {
                state.isLoading = false;
                state.error = action.payload as string;
            })
            // Website content extraction
            .addCase(extractWebsiteContent.pending, (state) => {
                state.isLoading = true;
                state.error = null;
            })
            .addCase(extractWebsiteContent.fulfilled, (state, action) => {
                state.isLoading = false;
                state.extractedContent = action.payload;
                state.contentType = RESOURCE_CONTENT_TYPE.WEBSITE;
                state.textContent = action.payload;
            })
            .addCase(extractWebsiteContent.rejected, (state, action) => {
                state.isLoading = false;
                state.error = action.payload as string;
            });
    },
});

export const { setInputUrl, setActiveTab, setTextContent, resetExtractionState, setExtractionContent, setContentType } =
    contentExtractionSlice.actions;

export default contentExtractionSlice.reducer;
