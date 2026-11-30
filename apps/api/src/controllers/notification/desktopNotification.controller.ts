import type { Request, Response } from 'express';
import { setTimeout as delay } from 'node:timers/promises';
import { BadRequest, ServiceUnavailable } from '@/core/error';
import { isDesktopNotificationId, listDesktopNotifications } from '@/repositories/desktopNotification.repo';
import { getUserIdFromRequest } from '@/utils/auth/authHelpers.utils';

const MAX_STREAMS = 8;
const liveStreams = new Set<Response>();

export const closeDesktopNotificationStreams = () => {
    for (const stream of liveStreams) stream.end();
};

export const streamDesktopNotifications = async (req: Request, res: Response): Promise<void> => {
    const ownerId = getUserIdFromRequest(req);
    let cursor = req.get('Last-Event-ID');
    if (cursor !== undefined && !isDesktopNotificationId(cursor)) throw new BadRequest('Invalid notification cursor');
    if (liveStreams.size >= MAX_STREAMS) throw new ServiceUnavailable('Too many local notification connections');

    const disconnected = new AbortController();
    liveStreams.add(res);
    const release = () => {
        disconnected.abort();
        liveStreams.delete(res);
    };
    res.once('close', release);
    res.once('finish', release);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write('retry: 3000\n\n');

    const deliver = async () => {
        while (!disconnected.signal.aborted) {
            const rows = await listDesktopNotifications(ownerId, cursor);
            if (disconnected.signal.aborted) return;
            if (cursor === undefined) rows.reverse();
            for (const notification of rows) {
                const message = notification.read ? '' : `data: ${JSON.stringify(notification)}\n`;
                if (!res.write(`id: ${notification.id}\n${message}\n`)) return;
                cursor = notification.id;
            }
            if (!res.write(': heartbeat\n\n')) return;
            await delay(2000, undefined, { signal: disconnected.signal });
        }
    };
    await deliver().catch(() => undefined);
    release();
    res.end();
};
