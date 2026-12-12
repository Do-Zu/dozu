import { Request, Response } from 'express';
import { SuccessResponse } from '@/core/success';
import type { AddConnectionDto, PatchConnectionDto, TestConnectionDto } from '@/dtos/ai/connection.dto';
import { providerConnectionService } from '@/services/ai/providerConnection.service';

/**
 * The routes behind Settings > AI providers. Each body is what the validation middleware let through: unknown fields
 * (the client's `timestamp` and `timezone`) are already gone. None of these answers carries a key.
 */

/** GET /api/ai/connections */
export const listConnections = async (_req: Request, res: Response): Promise<void> => {
    SuccessResponse.ok(res, await providerConnectionService.list());
};

/** POST /api/ai/connections/test: tries an address and key that are not saved. A failed test is still a 200. */
export const testConnectionDraft = async (req: Request, res: Response): Promise<void> => {
    SuccessResponse.ok(res, await providerConnectionService.testDraft(req.validated?.body as TestConnectionDto));
};

/** POST /api/ai/connections */
export const addConnection = async (req: Request, res: Response): Promise<void> => {
    const added = await providerConnectionService.add(req.validated?.body as AddConnectionDto);
    SuccessResponse.created(res, added);
};

/** POST /api/ai/connections/:id/test: tries a saved connection with its saved key. The body is ignored. */
export const testStoredConnection = async (req: Request, res: Response): Promise<void> => {
    SuccessResponse.ok(res, await providerConnectionService.testStored(req.params.id));
};

/** PATCH /api/ai/connections/:id */
export const patchConnection = async (req: Request, res: Response): Promise<void> => {
    const patched = await providerConnectionService.update(req.params.id, req.validated?.body as PatchConnectionDto);
    SuccessResponse.ok(res, patched);
};

/** PUT /api/ai/selection: the Learner's default connection and model. */
export const putSelection = async (req: Request, res: Response): Promise<void> => {
    SuccessResponse.ok(res, await providerConnectionService.select(req.validated?.body));
};

/** DELETE /api/ai/connections/:id */
export const deleteConnection = async (req: Request, res: Response): Promise<void> => {
    SuccessResponse.ok(res, await providerConnectionService.remove(req.params.id));
};
