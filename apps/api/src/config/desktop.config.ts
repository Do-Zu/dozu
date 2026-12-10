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

/** The Local Service listens on loopback only; it never takes a LAN or wildcard address. */
export const LOOPBACK_HOST = '127.0.0.1';

/** Interface to bind: loopback in the Desktop App, Node's default (all interfaces) for the Website build. */
export const listenHost = (env: NodeJS.ProcessEnv = process.env): string | undefined =>
    isDesktopMode(env) ? LOOPBACK_HOST : undefined;

/** Origins allowed in CORS in addition to ALLOWED_ORIGINS. */
export const desktopOrigins = (env: NodeJS.ProcessEnv = process.env): string[] =>
    isDesktopMode(env) ? [DESKTOP_UI_ORIGIN] : [];

const safeEqual = (a: string, b: string): boolean => {
    const ha = crypto.createHash('sha256').update(a).digest();
    const hb = crypto.createHash('sha256').update(b).digest();
    return crypto.timingSafeEqual(ha, hb);
};

/** True when `given` is the launch token. Constant time. */
export const isLaunchToken = (given: unknown, expected: string): boolean =>
    typeof given === 'string' && given.length > 0 && safeEqual(given, expected);

/**
 * Requires the per-launch token (header x-dozu-launch-token) the Desktop App generated, so no other local
 * process or web page can use the Local Service. Without DOZU_LAUNCH_TOKEN (Website build) it lets every
 * request through, except in the Desktop App (DOZU_DESKTOP=1), where a missing token means a broken launch and
 * every request is refused. A CORS preflight (OPTIONS) carries no custom header and is answered by cors()
 * before this runs; it reaches nothing.
 * The token is never echoed back or logged.
 */
export const launchTokenGuard =
    (env: NodeJS.ProcessEnv = process.env): RequestHandler =>
    (req: Request, res: Response, next: NextFunction) => {
        const expected = env.DOZU_LAUNCH_TOKEN;
        if (!expected) {
            if (env.DOZU_DESKTOP !== '1') return next();
            res.status(401).json({ status: 'error', code: 401, message: 'Launch token is not configured' });
            return;
        }
        if (isLaunchToken(req.header(LAUNCH_TOKEN_HEADER), expected)) return next();
        res.status(401).json({ status: 'error', code: 401, message: 'Invalid launch token' });
    };
