import { Response } from 'express';
import { streamErrorCodeOf } from '@/ai';
import { STATUS_GEN } from '@/services/generative/utils/constant';

/** The packets of a reply streamed from the Learner's Provider: generation and lesson chat speak the same ones. */

const CHECK_CONNECTION_HINT = 'Check your connection to the provider in Settings, then try again.';

export const sendPacket = (res: Response, packet: Record<string, unknown>) => res.write(`data: ${JSON.stringify(packet)}\n\n`);

/** The last packet of a failed stream, with the stable `code` the web client branches on. */
export function errorPacket(error: unknown) {
    const code = streamErrorCodeOf(error);
    const message = error instanceof Error ? error.message : String(error);
    return {
        status: STATUS_GEN.error,
        // The call is not retried, so the Learner is told where to look before running it again.
        message: code === 'provider_error' ? `${message} ${CHECK_CONNECTION_HINT}` : message,
        code,
    };
}
