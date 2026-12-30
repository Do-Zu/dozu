import { NextFunction, Request, Response } from 'express';
import { cache } from '@/libs/cache/memoryCache';
import { SCHEDULE_MEMO_PREFIX } from '@/services/schedule/schedule.service';

const READ_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/**
 * The generated week is memoised, and lessons, items, reviews and free time all change it: any request that may write
 * drops it, before it runs and again when it ends (a week generated meanwhile may hold what was there before).
 */
export const forgetGeneratedSchedulesOnWrite = (req: Request, res: Response, next: NextFunction) => {
    if (!READ_METHODS.includes(req.method) && req.path !== '/schedule/generate') {
        const forget = () => cache.delete(SCHEDULE_MEMO_PREFIX);
        forget();
        res.once('close', forget);
    }
    next();
};
