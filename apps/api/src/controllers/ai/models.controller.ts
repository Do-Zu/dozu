import { Request, Response } from 'express';
import { listConnectionModels } from '@/ai';
import { SuccessResponse } from '@/core/success';

class ModelsController {
    /** The connections and models the Learner can choose from. Secrets never leave the Local Service. */
    async listModels(_req: Request, res: Response) {
        const connections = await listConnectionModels();
        SuccessResponse.ok(res, { connections });
    }
}

export const modelsController = new ModelsController();
