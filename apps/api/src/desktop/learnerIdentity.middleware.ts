import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { learnerIdentity } from '@/desktop/learner';

/** Every request is from the Learner (ADR 0001): there is no token to read, verify or refresh. */
export const learnerIdentityMiddleware: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
    req.currentUser = { ...learnerIdentity };
    next();
};
