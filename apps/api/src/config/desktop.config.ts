import crypto from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Desktop App mode. The Desktop App's supervisor starts this service with DOZU_DATA_DIR and a per-run
 * DOZU_LAUNCH_TOKEN (and, for convenience, DOZU_DESKTOP=1, a loopback HOST and PORT; none is required). The Website build sets none of these.
 */
export const DESKTOP_UI_ORIGIN = 'app://dozu';
export const LAUNCH_TOKEN_HEADER = 'x-dozu-launch-token';

/** A data folder (DOZU_DATA_DIR) is what makes this the Desktop App's service; DOZU_DESKTOP=1 says so explicitly. */
export const isDesktopMode = (env: NodeJS.ProcessEnv = process.env): boolean =>
    env.DOZU_DESKTOP === '1' || Boolean(env.DOZU_DATA_DIR);

/** Origins allowed in CORS in addition to ALLOWED_ORIGINS. */
export const desktopOrigins = (env: NodeJS.ProcessEnv = process.env): string[] =>
    isDesktopMode(env) ? [DESKTOP_UI_ORIGIN] : [];

const safeEqual = (a: string, b: string): boolean => {
    const ha = crypto.createHash('sha256').update(a).digest();
    const hb = crypto.createHash('sha256').update(b).digest();
    return crypto.timingSafeEqual(ha, hb);
};

/**
 * Lets the supervisor confirm it is talking to the process it launched, not to something else
 * that took the port. Without DOZU_LAUNCH_TOKEN (Website build) it lets every request through.
 */
export const launchTokenGuard =
    (env: NodeJS.ProcessEnv = process.env): RequestHandler =>
    (req: Request, res: Response, next: NextFunction) => {
        const expected = env.DOZU_LAUNCH_TOKEN;
        if (!expected) return next();
        const given = req.header(LAUNCH_TOKEN_HEADER);
        if (given && safeEqual(given, expected)) return next();
        res.status(401).json({ status: 'error', code: 401, message: 'Invalid launch token' });
    };
