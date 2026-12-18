import { Request, Response } from 'express';
import { streamGenerationService } from '@/services/generative/v4/streamGeneration.service';
import { streamErrorCodeOf } from '@/ai';
import { STATUS_GEN } from '@/services/generative/utils/constant';
import logger from '@/utils/logger';

const CHECK_CONNECTION_HINT = 'Check your connection to the provider in Settings, then try again.';

const send = (res: Response, packet: Record<string, unknown>) => res.write(`data: ${JSON.stringify(packet)}\n\n`);

/**
 * POST /generate/v4/stream. Body: `{ content, type, options? }`. A bad request (no content, unknown type, too many
 * items, malformed `options.model`) is refused before the stream starts, as an ordinary error response with its
 * HTTP status and `{ message }`, and the Provider is never called.
 *
 * Otherwise the answer is 200 server-sent events, each `data: <JSON>` packet one of:
 *
 *   { status: 'connected' }                        first, once. The stream is open.
 *   { status: 'connected', data: '<text>' }        one per text delta. Concatenate the deltas: they are the whole
 *                                                  reply, in the format the prompt of `type` asks for.
 *   { status: 'completed' }                        last, once. The reply is complete and matches its format.
 *   { status: 'error', message, code }             last, once, instead of `completed`. Deltas already sent stay valid.
 *
 * `code` is stable, branch on it, not on `message` (which is for the Learner to read):
 *   no_provider       no connection, no default or model chosen, or the chosen connection is gone
 *   signin_required   sign-in or key cannot be used any more (expired, unreadable, or the Provider answered 401)
 *   usage_limit       Provider answered 429 (rate limit, quota) or 402 (no credit)
 *   context_too_long  the content does not fit the chosen model
 *   invalid_output    the reply does not match the format of `type`
 *   provider_error    anything else (unreachable, 5xx, unknown)
 *
 * If the client closes the connection the Provider call is aborted and nothing more is written.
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
            const code = streamErrorCodeOf(error);
            const message = error instanceof Error ? error.message : String(error);
            send(res, {
                status: STATUS_GEN.error,
                // The call is not retried, so the Learner is told where to look before running it again.
                message: code === 'provider_error' ? `${message} ${CHECK_CONNECTION_HINT}` : message,
                code,
            });
        }
    } finally {
        res.end();
    }
};
