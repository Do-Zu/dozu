import { embeddingRepo, IReturnItemQuery, NewEmbedding } from '@/repositories/embedding/embedding.repo';
import { EmbeddingInput, EmbeddingInputRequest, EmbeddingInputType, EmbeddingResult, IQuerySimilarity } from './embedding.type';
import { isEmpty } from '@/utils/common';
import { TypeMetaDataChunkEmbed } from '@/models/embedding';
import { localEmbedder, type TextEmbedder } from '@/embedding';
import logger from '@/utils/logger';

/**
 * Base strategy interface for different embedding types
 */
export interface IEmbeddingStrategy {
    process(input: EmbeddingInput): Promise<EmbeddingResult>;
    canHandle(input: EmbeddingInputType): boolean;
    queryTopSimilarity(payload: IQuerySimilarity): Promise<IReturnItemQuery[]>;
}

/** Texts are embedded in the Local Service itself (ADR 0006); there is no embedding service to call. */
export abstract class BaseEmbeddingStrategy implements IEmbeddingStrategy {
    constructor(protected readonly embedder: TextEmbedder = localEmbedder) {}

    /**
     * Check if this strategy can handle the given input
     */
    public abstract canHandle(type: EmbeddingInputType): boolean;

    /**
     * Process the input and generate embeddings
     */
    public abstract process(payload: EmbeddingInputRequest): Promise<EmbeddingResult>;

    /**
     *
     * @param payload IQuerySimilarity
     */
    public async queryTopSimilarity(payload: IQuerySimilarity): Promise<IReturnItemQuery[]> {
        try {
            const { query, topicId, topK } = payload;

            const queryEmbedding = await this.embedder.embedOne(query);

            // only vectors made by this embedder's model are comparable to the query's
            const similarEmbeddings = await embeddingRepo.findSimilarEmbeddings({
                queryEmbedding,
                topicId,
                topK,
                embeddingModel: this.embedder.modelKey,
            });

            const results: IReturnItemQuery[] = similarEmbeddings.map(item => ({
                embeddingId: item.embeddingId,
                topicId: item.topicId,
                contentType: item.contentType,
                originContent: item.originContent as TypeMetaDataChunkEmbed,
                metadata: item.metadata,
                createdAt: item.createdAt,
                similarity: item.similarity,
            }));

            return results;
        } catch (error) {
            logger.error('EmbeddingStrategy: queryTopSimilarity ', error);
            throw error;
        }
    }

    /**
     * Store Embedding
     */
    protected async storageVectorAfterEmbedding(data: NewEmbedding[]) {
        if (isEmpty(data)) return [];
        return await embeddingRepo.insertEmbeddingsBatch(data);
    }
}
