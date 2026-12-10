import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { learnerIdentity } from '@/desktop/learner';

/**
 * Identifies the request as the Learner's (ADR 0001): no token is read, verified or refreshed and there are no
 * roles, so whatever Authorization header a client still sends is ignored. Kept under this name so the 30-odd
 * route modules that mount it stay as they are. The JWT version is in apps/api/archive/auth.
 */
export const authMiddleware: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
    req.currentUser = { ...learnerIdentity };
    next();
};
