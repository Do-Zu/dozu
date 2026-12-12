import { BaseEmbeddingStrategy } from '../BaseEmbeddingStrategy';
import { EmbeddingInputRequest, EmbeddingInputType, EmbeddingResult, EnumEmbeddingInput } from '../embedding.type';
import { BadRequest } from '@/core/error';
import logger from '@/utils/logger';
import { compareIgnoreCapitalization, isNilOrEmpty, toNumber } from '@/utils/common';

import { calculateAttributeEmbedding } from '@/utils/youtube/youtube.util';
import { NewEmbedding } from '@/repositories/embedding/embedding.repo';
import { EnumContentSegmentType } from '@/models';
import { YoutubeResourceMetadata } from '@/services/inputSet/types/inputSet.type';
import { transcriptSentences } from '../transcriptSentences';

interface EmbeddingItemRes {
    start: number;
    text: string;
    embedding: number[];
}
class YoutubeEmbeddingService extends BaseEmbeddingStrategy {
    public canHandle(type: EmbeddingInputType): boolean {
        return compareIgnoreCapitalization(type, EnumEmbeddingInput.YOUTUBE);
    }

    public async process(payload: EmbeddingInputRequest): Promise<EmbeddingResult> {
        try {
            const { topicId, type, metadata } = payload;

            if (isNilOrEmpty(metadata)) throw new BadRequest('Empty Meta Data For Youtube Type');

            const { videoInfo, lengthContent, wordCount, segments } = metadata as YoutubeResourceMetadata;

            const { videoId } = videoInfo;

            if (isNilOrEmpty(videoId)) {
                throw new BadRequest('Video Id Invalid');
            }

            const duration = toNumber(videoInfo?.duration, 0);

            const { maxGap, minLength } = calculateAttributeEmbedding({
                lengthContent,
                duration,
                wordCount,
            });

            // captions -> sentences -> one vector each, embedded in the Local Service (was the Python service's
            // /youtube/segments/embedding)
            const sentences = transcriptSentences(segments ?? [], maxGap, minLength);
            const vectors = await this.embedder.embed(sentences.map(s => s.text));
            const embeddings: EmbeddingItemRes[] = sentences.map((s, i) => ({ start: s.start, text: s.text, embedding: vectors[i] }));

            const listEmbeddingAdapter = this.adapterChunkItemAfterEmbedding({
                topicId,
                embeddings,
                type,
            });

            const storages = await this.storageVectorAfterEmbedding(listEmbeddingAdapter);

            return {
                type,
                metadata,
                count: storages.length,
                data: storages,
            };
        } catch (error) {
            logger.error('YoutubeEmbeddingService: process ', error);
            throw error;
        }
    }

    private adapterChunkItemAfterEmbedding({
        topicId,
        type,
        embeddings,
    }: {
        topicId: number;
        type: string;
        embeddings: EmbeddingItemRes[];
    }): NewEmbedding[] {
        try {
            if (!embeddings || embeddings.length === 0) return [];

            return embeddings.map(({ embedding: vector, start, text }, index) => ({
                contentType: type,
                embedding: vector,
                embeddingModel: this.embedder.modelKey,
                embeddedText: text,
                originContent: {
                    content: text,
                    type: EnumContentSegmentType.TEXT,
                },
                metadata: {
                    startTime: start,
                },
                topicId,
                chunkIndex: index,
            }));
        } catch (error) {
            logger.error('YoutubeEmbedding Service:  adapterChunkItemAfterEmbedding', error);
            return [];
        }
    }
}

export const youtubeEmbeddingService = new YoutubeEmbeddingService();
