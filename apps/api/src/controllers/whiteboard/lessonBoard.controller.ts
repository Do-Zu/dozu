import { Request, Response } from 'express';
import { ProviderError, StructuredOutputError, streamErrorCodeOf } from '@/ai';
import { AppError, CodedError } from '@/core/error';
import requestHelper from '@/core/request/request.helper';
import { SuccessResponse } from '@/core/success';
import { lessonBoardService } from '@/services/whiteboard/lessonBoard.service';
import { getUserIdFromRequest } from '@/utils/auth/authHelpers.utils';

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

/** DELETE /topics/:topicId/board. */
export const deleteLessonBoard = async (req: Request, res: Response) => {
    await lessonBoardService.remove(lessonOf(req));
    SuccessResponse.ok(res, null);
};
