import { Request, Response } from 'express';
import { streamGenerationService } from '@/services/generative/v4/streamGeneration.service';
import { STATUS_GEN } from '@/services/generative/utils/constant';
import logger from '@/utils/logger';

const send = (res: Response, packet: Record<string, unknown>) => res.write(`data: ${JSON.stringify(packet)}\n\n`);

/**
 * POST /generate/v4/stream. Server-sent events: `{status:'connected'}`, then `{status:'connected', data:<text>}` per
 * delta, then `{status:'completed'}` or `{status:'error', message}`. A bad request is an ordinary error response,
 * because it is refused before the stream starts.
 */
export const streamGeneration = async (req: Request, res: Response) => {
    const { content, type, options } = req.body ?? {};
    const clientGone = new AbortController();

    const stream = streamGenerationService.start({ content, type, options }, clientGone.signal);

    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
    });
    send(res, { status: STATUS_GEN.connected });

    res.on('close', () => {
        clientGone.abort();
        logger.info('Client left the generation stream');
    });

    try {
        for await (const delta of stream) {
            if (clientGone.signal.aborted) return;
            send(res, { status: STATUS_GEN.connected, data: delta });
        }
        if (!clientGone.signal.aborted) send(res, { status: STATUS_GEN.completed });
    } catch (error) {
        if (!clientGone.signal.aborted) {
            send(res, { status: STATUS_GEN.error, message: error instanceof Error ? error.message : String(error) });
        }
    } finally {
        res.end();
    }
};
