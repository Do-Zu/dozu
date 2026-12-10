import { Request, Response } from 'express';
import { listConnectionModels } from '@/ai';
import { SuccessResponse } from '@/core/success';

/** GET /api/ai/models: the connections and models the Learner can choose from. Secrets never leave the Local Service. */
export const listModels = async (_req: Request, res: Response): Promise<void> => {
    const connections = await listConnectionModels();
    SuccessResponse.ok(res, { connections });
};
