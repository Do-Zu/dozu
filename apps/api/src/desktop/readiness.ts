import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { isDesktopMode } from '@/config/desktop.config';

/**
 * Whether the Local Service can serve requests. In desktop mode that means the Learner's database is
 * open and migrated. The Website build has no desktop database to wait for, so it is always ready.
 */
export interface Readiness {
    readonly desktop: boolean;
    isReady(): boolean;
    markDatabaseReady(): void;
    markDatabaseClosed(): void;
    /** Runs `callback` when the database is ready (at once if it already is, or in Website mode). */
    onReady(callback: () => void): void;
}

export function createReadiness({ desktop }: { desktop: boolean }): Readiness {
    let databaseReady = false;
    const waiting: Array<() => void> = [];
    return {
        desktop,
        isReady: () => !desktop || databaseReady,
        markDatabaseReady: () => {
            databaseReady = true;
            waiting.splice(0).forEach(callback => callback());
        },
        onReady: callback => {
            if (!desktop || databaseReady) callback();
            else waiting.push(callback);
        },
        markDatabaseClosed: () => {
            databaseReady = false;
        },
    };
}

/** The process-wide readiness the entry point, the database startup and /health share. */
export const readiness: Readiness = createReadiness({ desktop: isDesktopMode() });

/** GET /health: 200 once ready, 503 before. The Desktop App's supervisor polls it to decide the service is up. */
export const createHealthHandler =
    (state: Readiness): RequestHandler =>
    (_req: Request, res: Response, _next: NextFunction) => {
        if (!state.isReady()) {
            res.status(503).json({ status: 'starting', code: 503, message: 'Local Service is starting' });
            return;
        }
        res.status(200).json({
            message: 'Hello, World!',
            code: 200,
            status: 'success',
            ready: true,
            ...(state.desktop ? { database: 'ready' } : {}),
        });
    };
