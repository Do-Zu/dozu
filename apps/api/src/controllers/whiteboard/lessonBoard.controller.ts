import { Request, Response } from 'express';
import { ProviderError, StructuredOutputError, streamErrorCodeOf } from '@/ai';
import { AppError, CodedError } from '@/core/error';
import requestHelper from '@/core/request/request.helper';
import { SuccessResponse } from '@/core/success';
import { STATUS_GEN } from '@/services/generative/utils/constant';
import { lessonBoardService } from '@/services/whiteboard/lessonBoard.service';
import { explainService, type ExplainStreamEvent } from '@/services/whiteboard/explain.service';
import { lessonBoardAskService } from '@/services/whiteboard/lessonBoardAsk.service';
import { getUserIdFromRequest } from '@/utils/auth/authHelpers.utils';
import logger from '@/utils/logger';
import { errorPacket, sendPacket } from '@/utils/sse/streamPackets';

const lessonOf = (req: Request) => ({
    userId: getUserIdFromRequest(req),
    topicId: requestHelper.getIdParam(req, 'topicId'),
});

/** Ends the provider request when the browser closes the connection before the answer was sent. */
function cancelWhenClientLeaves(req: Request, res: Response): AbortSignal {
    const gone = new AbortController();
    res.on('close', () => {
        if (!res.writableFinished) gone.abort();
    });
    req.on('aborted', () => gone.abort());
    return gone.signal;
}

/** A failed provider request keeps its HTTP status and also says why, in the `errorCode` the web client branches on. */
async function withProviderCode<T>(work: () => Promise<T>): Promise<T> {
    try {
        return await work();
    } catch (error) {
        const code = streamErrorCodeOf(error);
        const fromProvider = error instanceof ProviderError || error instanceof StructuredOutputError || code !== 'provider_error';
        if (fromProvider && error instanceof AppError) throw new CodedError(error.message, error.statusCode, code);
        throw error;
    }
}

/** GET /topics/:topicId/board: whether a board can be made, and the unfinished one. */
export const getLessonBoard = async (req: Request, res: Response) => {
    SuccessResponse.ok(res, await lessonBoardService.overview(lessonOf(req)));
};

/**
 * POST /topics/:topicId/board. Body: `{ passage, kind, confusion?, screenNote?, ignoreScreen?, makeAnyway?, replace?,
 * language?, model? }`. Answers with `{ outcome: 'board', board }`, `{ outcome: 'chat', reason }` or `{ outcome:
 * 'needs_screen' }`. Closing the connection stops the request to the provider.
 */
export const makeLessonBoard = async (req: Request, res: Response) => {
    const topic = requestHelper.getResource(req, 'topic') as { name: string };
    const signal = cancelWhenClientLeaves(req, res);
    const body = req.body ?? {};
    // only the fields of the request are read from the body: the lesson and the learner come from the route
    const outcome = await withProviderCode(() =>
        lessonBoardService.make(
            {
                ...lessonOf(req),
                title: topic.name,
                passage: body.passage,
                kind: body.kind,
                confusion: body.confusion,
                screenNote: body.screenNote,
                ignoreScreen: body.ignoreScreen,
                makeAnyway: body.makeAnyway,
                replace: body.replace,
                language: body.language,
                model: body.model,
            },
            signal
        )
    );
    SuccessResponse.ok(res, outcome);
};

/** PATCH /topics/:topicId/board. Body: `{ learnerItems?, draft? }`, both checked. */
export const saveLessonBoard = async (req: Request, res: Response) => {
    SuccessResponse.ok(res, await lessonBoardService.save(lessonOf(req), req.body));
};

/** POST /topics/:topicId/board/answers. Body: `{ answer, model? }`. One request to the provider, or two. */
export const checkLessonBoardAnswer = async (req: Request, res: Response) => {
    const topic = requestHelper.getResource(req, 'topic') as { name: string };
    const signal = cancelWhenClientLeaves(req, res);
    const body = req.body ?? {};
    SuccessResponse.ok(
        res,
        await withProviderCode(() => lessonBoardService.checkAnswer({ ...lessonOf(req), title: topic.name, answer: body.answer, model: body.model }, signal))
    );
};

/** POST /topics/:topicId/board/reveal: "Show the answer". No request to the provider. */
export const revealLessonBoardAnswer = async (req: Request, res: Response) => {
    SuccessResponse.ok(res, await lessonBoardService.reveal(lessonOf(req)));
};

/**
 * POST /topics/:topicId/board/questions/stream. Body: `{ id, question, partId?, facts?, model? }`. Answers with the
 * server-sent events of the lesson chat: `{ status: 'connected' }`, then `{ status: 'connected', data }` with the text
 * (whole places and `[general]` marks only), `{ status: 'connected', event: 'light', partId }`, `{ status:
 * 'connected', event: 'offer' }`, and last `{ status: 'completed', message }`. The question and answer are saved with
 * the board once the answer is complete; closing the connection stops the answer and saves what had arrived; a failed
 * answer saves nothing. Nothing in a packet states the hidden answer unless the tutor does while the box is filled.
 */
export const streamLessonBoardQuestion = async (req: Request, res: Response) => {
    const topic = requestHelper.getResource(req, 'topic') as { name: string };
    const clientGone = new AbortController();
    res.on('close', () => clientGone.abort());
    const body = req.body ?? {};

    const stream = await lessonBoardAskService.ask(
        { ...lessonOf(req), title: topic.name, body, model: body.model },
        clientGone.signal
    );

    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
    });
    sendPacket(res, { status: STATUS_GEN.connected });

    try {
        for await (const event of stream) {
            if (clientGone.signal.aborted) break;
            if (event.type === 'text') sendPacket(res, { status: STATUS_GEN.connected, data: event.text });
            else if (event.type === 'light') sendPacket(res, { status: STATUS_GEN.connected, event: 'light', partId: event.partId });
            else if (event.type === 'offer') sendPacket(res, { status: STATUS_GEN.connected, event: 'offer' });
            else sendPacket(res, { status: STATUS_GEN.completed, message: event.message });
        }
    } catch (error) {
        if (!clientGone.signal.aborted) sendPacket(res, errorPacket(error));
        else logger.info('Client left the board question stream');
    } finally {
        res.end();
    }
};

/**
 * POST /topics/:topicId/board/explanations/stream. Body: `{ passage, kind, confusion?, language?, model? }`, as for a board. A
 * trial that learners do not see: the learner's Provider explains the passage step by step. Server-sent events:
 * `{ status: 'connected' }`, then `{ status: 'connected', event: 'plan', title, steps }` (the names of the steps), then
 * `{ status: 'connected', event: 'step', index, step }` for each step once it has passed its checks (never unchecked text),
 * and last `{ status: 'completed', outcome: 'complete' | 'words', steps }` or `{ status: 'error', message, code }`, which comes
 * after the steps already sent. `words`: a few plain words would help more than a board. **Nothing is stored** and the saved
 * board of the lesson is never read or changed. The first event is awaited before the answer begins, so a request that fails at
 * once (no provider, over the quota, signed out) answers with an HTTP status and the `errorCode` that `POST /board` gives.
 * Closing the connection stops the request to the Provider.
 *
 * **Questions.** Body `questions: false` (the learner turned them off) asks for none; absent or `true` asks for them. After
 * `completed`, and only when the explanation was told to its last step, the same connection may carry `{ status: 'connected', event:
 * 'question', index, question: { ask, answer, why, help } }` for steps (each `index` is that of a `step` packet, in step order),
 * and then it is closed. Nothing that goes wrong with the questions is ever sent: the connection just ends with no question.
 */
export const streamLessonBoardExplanation = async (req: Request, res: Response) => {
    const topic = requestHelper.getResource(req, 'topic') as { name: string };
    const clientGone = new AbortController();
    res.on('close', () => clientGone.abort());
    const body = req.body ?? {};

    const stream = await explainService.explain(
        { ...lessonOf(req), title: topic.name, passage: body.passage, kind: body.kind, confusion: body.confusion, language: body.language, model: body.model, questions: body.questions },
        clientGone.signal
    );

    // the first event is awaited before the answer begins: a request that fails at once has an HTTP status and code, as a board has
    const first = await withProviderCode(() => stream.next()).catch(error => {
        if (clientGone.signal.aborted) return undefined;
        throw error;
    });
    if (!first) return void res.end();

    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
    });
    sendPacket(res, { status: STATUS_GEN.connected });

    const send = (event: ExplainStreamEvent) => {
        if (event.type === 'plan') sendPacket(res, { status: STATUS_GEN.connected, event: 'plan', title: event.title, steps: event.steps });
        else if (event.type === 'step') sendPacket(res, { status: STATUS_GEN.connected, event: 'step', index: event.index, step: event.step });
        else if (event.type === 'question') sendPacket(res, { status: STATUS_GEN.connected, event: 'question', index: event.index, question: event.question });
        else sendPacket(res, { status: STATUS_GEN.completed, outcome: event.outcome, steps: event.steps });
    };
    try {
        if (!first.done) send(first.value);
        for await (const event of stream) {
            if (clientGone.signal.aborted) break;
            send(event);
        }
    } catch (error) {
        if (!clientGone.signal.aborted) sendPacket(res, errorPacket(error));
        else logger.info('Client left the explanation stream');
    } finally {
        res.end();
    }
};

/**
 * POST /topics/:topicId/board/objections. Body: `{ id, objection, model? }`. One request to the provider, or two.
 * Answers with `{ verdict, reply, quote, at, correction, objections }`; `reply` is null when it failed its checks twice,
 * and the correction waits for the box to be filled.
 */
export const objectToLessonBoard = async (req: Request, res: Response) => {
    const topic = requestHelper.getResource(req, 'topic') as { name: string };
    const signal = cancelWhenClientLeaves(req, res);
    const body = req.body ?? {};
    SuccessResponse.ok(
        res,
        await withProviderCode(() => lessonBoardAskService.object({ ...lessonOf(req), title: topic.name, body, model: body.model }, signal))
    );
};

/** DELETE /topics/:topicId/board. */
export const deleteLessonBoard = async (req: Request, res: Response) => {
    await lessonBoardService.remove(lessonOf(req));
    SuccessResponse.ok(res, null);
};
