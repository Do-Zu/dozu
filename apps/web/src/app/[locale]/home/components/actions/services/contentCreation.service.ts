import axios from 'axios';
import { getRequest, postRequest } from '@/api/api';
import {
    InsertContentTopicParams,
    IPayloadMetaDataResource,
    IYoutubeCaptionSegment,
    IYoutubeResponse,
    NonNullableInsertParams,
    ResourceMetadataMap,
    YoutubeResourcePayload,
} from '../types/resource.type';
import { ResourceContentType, RESOURCE_CONTENT_TYPE } from '../constants/resource';
import { extractYouTubeVideoId } from '../helper/helper';
import { countWords, isEmpty, isNilOrEmpty, safeDestructure } from '@/utils';
import topicService from '@/services/topic/topic.service';

/**
 * Service class to handle content creation operations
 */
class ContentCreationService {
    private readonly INPUT_SET_RESOURCES_ENDPOINT = '/input-set/resources';
    private readonly ENDPOINT = '/youtube/v3/transcript';
    private readonly BASE_API_EXTRACT_WEBSITE = '/api/website-content';

    public handleGetInfoVideo = async ({ pastedUrl }: { pastedUrl: string }): Promise<YoutubeResourcePayload> => {
        const queryParams = new URLSearchParams({ url: pastedUrl });

        const videoId = extractYouTubeVideoId(pastedUrl?.trim());

        if (videoId) queryParams.append('videoId', videoId);

        const { data } = await getRequest<unknown, IYoutubeResponse>(`${this.ENDPOINT}?${queryParams.toString()}`);

        let { transcript, metadata, segments } = safeDestructure(data, {
            transcript: '',
            metadata: {
                title: '',
            },
            segments: [],
        });

        if (isEmpty(transcript)) {
            transcript = segments.map((segment) => segment.text).join(' ');
        }

        const youtubePayload: YoutubeResourcePayload = {
            url: pastedUrl,
            videoInfo: {
                ...metadata,
                videoId: videoId!,
            },
            lengthContent: transcript.length,
            segments,
            content: transcript,
            wordCount: countWords(transcript),
        };

        return youtubePayload;
    };

    /**
     * Creates a topic and fills it with an imported source. When filling fails the topic is removed again, so that a
     * failed import leaves no half-made lesson behind for every retry to add to.
     */
    public createTopicWith = async (
        topic: { name: string; description: string },
        fill: (topicId: number) => Promise<void>,
    ) => {
        const { topicId } = await topicService.createTopic(topic);

        try {
            await fill(topicId);
        } catch (error) {
            // why the import failed matters more to the Learner than a removal that failed too
            await topicService.deleteTopic(topicId).catch(() => undefined);
            throw error;
        }

        return { topicId };
    };

    public createTopicContent = async ({
        name,
        description = '',
        contentType,
        payloadMetaData,
    }: {
        name: string;
        description: string;
        contentType: ResourceContentType;
        payloadMetaData: IPayloadMetaDataResource;
    }) => {
        return this.createTopicWith({ name, description }, async (topicId) => {
            const payload = {
                topicId,
                contentType,
                payload: payloadMetaData,
            } as InsertContentTopicParams;

            await this.insertContentTopic(payload);
        });
    };

    /**
     * Insert the original imported resource into the topic, based on how the user imported it.
     * - file: attach by from upload flow
     * - url (youtube): attach url + video metadata + transcript
     * - url (website): attach url + extracted content
     * - text: attach raw text
     */
    public async insertContentTopic(params: InsertContentTopicParams): Promise<void> {
        if (!this.hasValidContentType(params)) {
            return;
        }

        try {
            const metadata = this.resolveResourceMetadata(params);

            if (!metadata) {
                return;
            }

            //Insert input set content
            await postRequest(this.INPUT_SET_RESOURCES_ENDPOINT, {
                topicId: params.topicId,
                contentType: params.contentType,
                metadata,
            });
        } catch (error) {
            throw error;
        }
    }

    private hasValidContentType(params: InsertContentTopicParams): params is NonNullableInsertParams {
        return params.contentType !== null;
    }

    private resolveResourceMetadata(
        params: NonNullableInsertParams,
    ): ResourceMetadataMap[keyof ResourceMetadataMap] | null {
        switch (params.contentType) {
            case RESOURCE_CONTENT_TYPE.FILE: {
                return {
                    ...params.payload,
                };
            }
            case RESOURCE_CONTENT_TYPE.YOUTUBE: {
                const url = params.payload?.url;

                if (!url) {
                    return null;
                }

                return { ...params.payload };
            }
            case RESOURCE_CONTENT_TYPE.WEBSITE: {
                const url = params.payload?.url;
                const content = params.payload?.content;

                if (!url || !content) {
                    return null;
                }

                return { url, content };
            }
            case RESOURCE_CONTENT_TYPE.TEXT: {
                const content = params.payload?.content;

                if (!content) {
                    return null;
                }

                return { content };
            }
            default:
                return null;
        }
    }
}

export const resourceService = new ContentCreationService();
