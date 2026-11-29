import { SuccessResponse } from '@/core/success';
import { embeddingService } from '@/services/embedding/v1/embedding.service';
import { EmbeddingInputRequest, IQuerySimilarity } from '@/services/embedding/v1/embedding.type';
import { Request, Response } from 'express';
import { isDesktopRuntime } from '@/config/runtimePaths.config';
import { getUserIdFromRequest } from '@/utils/auth/authHelpers.utils';

class EmbeddingController {
    public processEmbedding = async (req: Request, res: Response) => {
        const payload = req.body as EmbeddingInputRequest;

        const result = await embeddingService.generateEmbedding({ ...payload, ownerId: undefined });

        SuccessResponse.ok(res, result);
    };

    public queryTopSimilarity = async (req: Request, res: Response) => {
        const payload = req.body as IQuerySimilarity;

        const result = await embeddingService.queryTopSimilarity({
            ...payload,
            ownerId: isDesktopRuntime ? getUserIdFromRequest(req) : undefined,
        });

        SuccessResponse.ok(res, result);
    };
}

export const embeddingController = new EmbeddingController();
