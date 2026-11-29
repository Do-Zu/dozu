import type { RequestHandler } from 'express';
import { Forbidden } from '@/core/error';
import {
    DESKTOP_SESSION_COOKIE,
    requireDesktopOwnerSession,
} from '@/services/auth/desktopOwnerSession.service';

export const DESKTOP_SESSION_BOOTSTRAP_PATH = '/api/desktop/session/bootstrap';

export const desktopSessionBoundary = (uiOrigin: string): RequestHandler => (req, _res, next) => {
    if (req.socket.remoteAddress !== '127.0.0.1'
        || req.headers.host !== `127.0.0.1:${req.socket.localPort}`) {
        throw new Forbidden('Invalid desktop API host');
    }

    if (req.method === 'GET' && req.path === '/health') {
        next();
        return;
    }

    const origin = req.headers.origin;
    if (req.method === 'POST' && req.path === DESKTOP_SESSION_BOOTSTRAP_PATH) {
        if (origin !== undefined) throw new Forbidden('Desktop session bootstrap requires the host process');
        next();
        return;
    }

    if (origin !== uiOrigin) throw new Forbidden('Invalid desktop UI origin');
    if (req.method !== 'OPTIONS') {
        req.currentUser = requireDesktopOwnerSession(req.cookies?.[DESKTOP_SESSION_COOKIE]);
    }
    next();
};
