import { SuccessResponse } from '@/core/success';
import { embeddingService } from '@/services/embedding/v1/embedding.service';
import { EmbeddingInputRequest, IQuerySimilarity } from '@/services/embedding/v1/embedding.type';
import { Request, Response } from 'express';
import { BadRequest } from '@/core/error';
import { EMBEDDING_MODEL, EMBEDDING_MODEL_KEY, localEmbedder } from '@/embedding';

const MAX_TEXT_LENGTH = 100_000;

class EmbeddingController {
    public processEmbedding = async (req: Request, res: Response) => {
        const payload = req.body as EmbeddingInputRequest;

        const result = await embeddingService.generateEmbedding(payload);

        SuccessResponse.ok(res, result);
    };

    public queryTopSimilarity = async (req: Request, res: Response) => {
        const payload = req.body as IQuerySimilarity;

        const result = await embeddingService.queryTopSimilarity(payload);

        SuccessResponse.ok(res, result);
    };

    /** The vector of one text, embedded alone (cut at 128 tokens), and the model that made it. */
    public embedText = async (req: Request, res: Response) => {
        const { text } = (req.body ?? {}) as { text?: unknown };
        if (typeof text !== 'string' || text.length > MAX_TEXT_LENGTH) throw new BadRequest(`text must be a string of at most ${MAX_TEXT_LENGTH} characters`);

        const embedding = await localEmbedder.embedOne(text);

        SuccessResponse.ok(res, { model: EMBEDDING_MODEL_KEY, dimensions: EMBEDDING_MODEL.dimensions, embedding });
    };

    /** Whether the embedding model is loaded (it loads on first use), and why the last load failed. */
    public status = async (_req: Request, res: Response) => {
        SuccessResponse.ok(res, localEmbedder.status());
    };
}

export const embeddingController = new EmbeddingController();
