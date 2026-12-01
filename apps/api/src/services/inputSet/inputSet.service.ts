import { BadRequest, InternalServerError, NotFoundError } from '@/core/error';
import { getInputSetByTopicId, getOwnedInputSetByTopicId, insertInputSet } from '@/repositories/inputSet.repo';
import { uploadFileServiceOnR2 } from '../uploads/files/upload.file.R2.service';
import { getLocalUploadInfo } from '../uploads/files/localUpload.service';
import { isDesktopRuntime } from '@/config/runtimePaths.config';
import youtubeService from '../youtube/youtube.service';
import { embeddingService } from '../embedding/v1/embedding.service';
import { requireDesktopEmbeddingReady } from '../embedding/v1/api/desktopEmbedding.api';
import { MetaDataInputEmbedding } from '../embedding/v1/embedding.type';
import { IBalancedSegment } from '@/types/youtube/youtube.type';
import {
    MediaResourceMetadata,
    MetaDataInputSet,
    RESOURCE_CONTENT_TYPE,
    ResourceContentType,
    TextResourceMetadata,
    TopicId,
    UploadFileResponse,
    WebsiteResourceMetadata,
    YoutubeResourceMetadata,
} from './types/inputSet.type';
import { checkAndConvertToString, isEmpty, isNilOrEmpty, safeDestructure } from '@/utils/common';

class InputSetService {
    public getDocumentService = async (topicId: number, ownerId: number) => {
        const inputSet = isDesktopRuntime
            ? await getOwnedInputSetByTopicId(topicId, ownerId)
            : await getInputSetByTopicId(topicId);

        if (!inputSet) {
            throw new NotFoundError('Input set not found for the given topicId');
        }

        const { metadata, setId, contentType, description, title } = inputSet;

        let data;

        const isFile = contentType === RESOURCE_CONTENT_TYPE.FILE;
        const isMedia = contentType === RESOURCE_CONTENT_TYPE.MEDIA;

        if (isDesktopRuntime && (isFile || isMedia)) {
            const fileKey = (metadata as UploadFileResponse | null)?.fileKey;
            if (typeof fileKey !== 'string') throw new NotFoundError('Local file reference not found');
            const upload = await getLocalUploadInfo(ownerId, fileKey);
            data = {
                fileId: upload.id,
                mimeType: upload.mimeType,
                ...(isMedia ? { content: (metadata as MediaResourceMetadata)?.content ?? [] } : {}),
            };
        } else if (isFile) {
            const fileContent = await this.handleGetFile({ metadata } as { metadata: { fileKey: string } });

            if (!fileContent) {
                throw new NotFoundError('Error: Document does not exist');
            }

            data = {
                fileUrl: fileContent.downloadUrl,
                expiresIn: fileContent.expiresIn,
            };
        } else if (contentType === RESOURCE_CONTENT_TYPE.YOUTUBE) {
            const { url, content, videoInfo } = metadata as {
                url?: string | null | undefined;
                content?: string | IBalancedSegment[] | null | undefined;
                videoInfo?: { videoId: string } | null | undefined;
            };
            if (
                url === null ||
                url === undefined ||
                content === null ||
                content === undefined ||
                videoInfo === null ||
                videoInfo === undefined
            ) {
                throw new NotFoundError('Error: Youtube content does not exist');
            }
            data = { url, content, videoInfo };
        } else if (isMedia) {
            const fileContent = await this.handleGetFile({ metadata } as { metadata: { fileKey: string } });

            if (!fileContent) {
                throw new NotFoundError('Error: Document does not exist');
            }

            data = {
                fileUrl: fileContent.downloadUrl,
                expiresIn: fileContent.expiresIn,
                content: (metadata as MediaResourceMetadata)?.content ?? [],
            };
        } else {
            throw new Error(`Error: Content type ${contentType} is not supported yet.`);
        }

        return {
            setId,
            contentType,
            description,
            title,
            data,
        };
    };

    /**
     *
     * @param param0  { metadata: { fileKey: string }
     * @returns file content
     */
    private handleGetFile = async ({ metadata }: { metadata: { fileKey: string } }) => {
        if (!metadata?.fileKey) {
            throw new InternalServerError('File key is missing');
        }

        const fileContent = await uploadFileServiceOnR2.generateDownloadPresignedUrl(metadata.fileKey);

        if (!fileContent) {
            throw new InternalServerError('Failed to retrieve file content');
        }

        return fileContent;
    };

    public handleInsertResource = async ({
        userId,
        topicId,
        contentType,
        metadata,
        title,
    }: {
        userId: number;
        topicId: number;
        metadata: MetaDataInputSet;
        contentType: ResourceContentType;
        title?: string;
    }) => {
        if (isDesktopRuntime && contentType !== RESOURCE_CONTENT_TYPE.MEDIA) requireDesktopEmbeddingReady();
        // Storage input set of topic
        let formattedMetadata: MetaDataInputSet = await this.convertYoutubeContentToBalancedSegments({ metadata, contentType });
        const desktopFile = isDesktopRuntime && contentType === RESOURCE_CONTENT_TYPE.FILE;
        const desktopMedia = isDesktopRuntime && contentType === RESOURCE_CONTENT_TYPE.MEDIA;
        if (desktopFile || desktopMedia) {
            const fileKey = (metadata as UploadFileResponse | undefined)?.fileKey;
            if (typeof fileKey !== 'string') throw new BadRequest('Missing local file ID');
            const upload = await getLocalUploadInfo(userId, fileKey);
            formattedMetadata = {
                ...upload,
                uploadedAt: upload.uploadedAt.toISOString(),
                ...(desktopMedia ? { content: (metadata as MediaResourceMetadata).content ?? [] } : {}),
            };
        }

        const inputSet = await insertInputSet({
            userId,
            topicId,
            title: checkAndConvertToString(title),
            contentType,
            metadata: formattedMetadata,
        });

        const parseMetaDataBelongTypeForEmbedding = this.resolveResourceMetadata({
            topicId,
            contentType,
            payload: desktopFile ? formattedMetadata : metadata,
        });

        if (isNilOrEmpty(parseMetaDataBelongTypeForEmbedding)) {
            throw new BadRequest('Parse Embedding Data Error');
        }

        // Processing embedding and store vector
        let embedding = null;
        if (contentType !== RESOURCE_CONTENT_TYPE.MEDIA) {
            embedding = await embeddingService.generateEmbedding({
                topicId,
                ownerId: userId,
                type: contentType,
                metadata: parseMetaDataBelongTypeForEmbedding!,
            });
        }

        return {
            inputSet,
            embedding,
        };
    };

    private resolveResourceMetadata(params: {
        topicId: TopicId;
        contentType: ResourceContentType;
        payload: MetaDataInputSet;
    }): MetaDataInputEmbedding | null {
        switch (params.contentType) {
            case RESOURCE_CONTENT_TYPE.FILE: {
                return { ...(params.payload as UploadFileResponse) };
            }
            case RESOURCE_CONTENT_TYPE.YOUTUBE: {
                if (isEmpty(params.payload)) {
                    return null;
                }

                return { ...(params.payload as YoutubeResourceMetadata) };
            }
            case RESOURCE_CONTENT_TYPE.WEBSITE: {
                const { url, content } = params.payload as WebsiteResourceMetadata;

                if (!url || !content) return null;

                return { url, content };
            }
            case RESOURCE_CONTENT_TYPE.TEXT: {
                const { content } = params.payload as TextResourceMetadata;

                if (!content) return null;

                return { content };
            }
            case RESOURCE_CONTENT_TYPE.MEDIA: {
                return { ...(params.payload as MediaResourceMetadata) };
            }
            default:
                return null;
        }
    }

    // if contentType is Youtube, convert its content in metadata to balanced segments that are executed in youtube service. It not, return initial metadata
    private async convertYoutubeContentToBalancedSegments({
        metadata,
        contentType,
    }: {
        metadata: MetaDataInputSet;
        contentType: ResourceContentType;
    }): Promise<MetaDataInputSet> {
        if (contentType !== RESOURCE_CONTENT_TYPE.YOUTUBE) {
            return metadata;
        }
        const youtubeMetadata = safeDestructure(metadata) as YoutubeResourceMetadata;
        const { content, segments } = youtubeMetadata;

        try {
            const balancedSegments = youtubeService.generateBalanceSegment({
                transcriptSegments: segments,
                lengthTranscript: content?.length,
            });

            return {
                ...youtubeMetadata,
                content: balancedSegments,
            };
        } catch (error) {
            throw new InternalServerError(`Failed to convert YouTube content to balanced segments: ${error}`);
        }
    }
}

export const inputSetService = new InputSetService();
