import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { DecodedTokenPayload } from '@/types/auth/jwtPayload.type';
import { learnerIdentity } from '@/desktop/learner';

/**
 * Desktop App identity: every request is from the Learner (ADR 0001), so there is no token to read, verify
 * or refresh. Whatever Authorization header a client still sends is ignored.
 */
export const identifyLearner = (req: Request): void => {
    req.currentUser = { ...learnerIdentity } as unknown as DecodedTokenPayload;
};

export const learnerIdentityMiddleware: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
    identifyLearner(req);
    next();
};
