import { Request, Response } from 'express';
import requestHelper from '@/core/request/request.helper';
import { SuccessResponse } from '@/core/success';
import { lessonChatService } from '@/services/chat/lessonChat.service';
import { STATUS_GEN } from '@/services/generative/utils/constant';
import { getUserIdFromRequest } from '@/utils/auth/authHelpers.utils';
import logger from '@/utils/logger';
import { errorPacket, sendPacket } from '@/utils/sse/streamPackets';

const lessonOf = (req: Request) => ({
    userId: getUserIdFromRequest(req),
    topicId: requestHelper.getIdParam(req, 'topicId'),
});

/** GET /topics/:topicId/chat: the saved conversation, and whether this lesson can be chatted about now. */
export const getLessonChat = async (req: Request, res: Response) => {
    SuccessResponse.ok(res, await lessonChatService.overview(lessonOf(req)));
};

/** DELETE /topics/:topicId/chat: starts the conversation over. */
export const clearLessonChat = async (req: Request, res: Response) => {
    await lessonChatService.clear(lessonOf(req));
    SuccessResponse.ok(res, null);
};

/**
 * POST /topics/:topicId/chat/stream. Body: `{ message, position?, model? }`, where `position` is the seconds into the
 * video or the PDF page. Answers with the same server-sent events as `/generate/v4/stream`. The question and reply are
 * saved once the reply is complete; closing the connection stops the reply and saves what had arrived; a failed reply
 * saves neither. The last event says `truncated` when the model stopped at its output limit.
 */
export const streamLessonChat = async (req: Request, res: Response) => {
    const { message, position, model } = req.body ?? {};
    const topic = requestHelper.getResource(req, 'topic') as { name: string };
    const clientGone = new AbortController();
    res.on('close', () => clientGone.abort());

    let truncated = false;
    const stream = await lessonChatService.start(
        { ...lessonOf(req), title: topic.name, message, position, model },
        clientGone.signal,
        () => (truncated = true)
    );

    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
    });
    sendPacket(res, { status: STATUS_GEN.connected });

    try {
        for await (const delta of stream) {
            if (clientGone.signal.aborted) break;
            sendPacket(res, { status: STATUS_GEN.connected, data: delta });
        }
        if (!clientGone.signal.aborted)
            sendPacket(res, { status: STATUS_GEN.completed, ...(truncated ? { truncated } : {}) });
    } catch (error) {
        if (!clientGone.signal.aborted) sendPacket(res, errorPacket(error));
        else logger.info('Client left the lesson chat stream');
    } finally {
        res.end();
    }
};
