import { ISaveAnswerBody, ISavedAnswer } from './quizPlay.types';

/**
 * The answers still to be saved, with no React in it. It outlives the Quiz tab, so leaving the tab does not lose
 * them. Saving an answer again changes nothing in the Local Service, so a lost reply is safe to retry.
 */

export interface IQueueCounts {
    unsaved: number;
    /** Answers the Local Service refused. They are not sent again. */
    failed: number;
    /** A save has failed and is waiting to be tried again. */
    retrying: boolean;
}

/** By `quizKey`. A quiz that never queued an answer has no entry. */
export type SaveQueueSnapshot = Readonly<Record<string, IQueueCounts>>;

export interface ISaveQueueConfig {
    save: (body: ISaveAnswerBody) => Promise<ISavedAnswer>;
    /** Called once per quiz, the first time a reply says it is finished. A failure is ignored. */
    onQuizFinished: (quizKey: string) => unknown;
}

const FIRST_WAIT_MS = 1000;
const LONGEST_WAIT_MS = 30_000;

/** The client errors that say "not now" rather than "no". */
const TRY_AGAIN_STATUSES = [408, 429];

const isRefusal = (error: unknown) => {
    const status = (error as { response?: { status?: number } } | null)?.response?.status;
    return status !== undefined && status >= 400 && status < 500 && !TRY_AGAIN_STATUSES.includes(status);
};

export function createSaveQueue({ save, onQuizFinished }: ISaveQueueConfig) {
    const pending: ISaveAnswerBody[] = [];
    const failed = new Map<string, number>();
    const finished = new Set<string>();
    const listeners = new Set<() => void>();
    const idleWaiters = new Set<() => void>();
    let snapshot: SaveQueueSnapshot = {};
    let sending = false;
    let retrying = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let nextWait = FIRST_WAIT_MS;

    const publish = () => {
        const next: Record<string, IQueueCounts> = {};
        for (const key of Object.keys(snapshot)) {
            next[key] = { unsaved: 0, failed: failed.get(key) ?? 0, retrying: false };
        }
        for (const { quizKey } of pending) {
            next[quizKey] ??= { unsaved: 0, failed: failed.get(quizKey) ?? 0, retrying: false };
            next[quizKey].unsaved += 1;
            next[quizKey].retrying = retrying;
        }
        snapshot = next;
        listeners.forEach((listener) => listener());
    };

    /** Removes the answer at the head, which is done with, and goes on to the next. */
    const settle = () => {
        pending.shift();
        retrying = false;
        nextWait = FIRST_WAIT_MS;
        sending = false;
        publish();
        if (pending.length) void send();
        else idleWaiters.forEach((done) => done());
    };

    async function send(): Promise<void> {
        if (sending || retryTimer !== null || !pending.length) return;
        sending = true;
        const body = pending[0];

        let reply: ISavedAnswer;
        try {
            reply = await save(body);
        } catch (error) {
            if (isRefusal(error)) {
                failed.set(body.quizKey, (failed.get(body.quizKey) ?? 0) + 1);
                settle();
                return;
            }
            sending = false;
            retrying = true;
            retryTimer = setTimeout(() => {
                retryTimer = null;
                void send();
            }, nextWait);
            nextWait = Math.min(nextWait * 2, LONGEST_WAIT_MS);
            publish();
            return;
        }

        if (reply.finished && !finished.has(body.quizKey)) {
            finished.add(body.quizKey);
            void new Promise((resolve) => resolve(onQuizFinished(body.quizKey))).catch(() => undefined);
        }
        settle();
    }

    return {
        push(body: ISaveAnswerBody) {
            pending.push(body);
            publish();
            void send();
        },

        /** Ends a wait between tries. */
        retryNow() {
            if (retryTimer === null) return;
            clearTimeout(retryTimer);
            retryTimer = null;
            void send();
        },

        /** Resolves true as soon as nothing is left to send, or false after `maxMs`. */
        whenIdle(maxMs: number): Promise<boolean> {
            if (!pending.length) return Promise.resolve(true);
            return new Promise((resolve) => {
                const done = () => {
                    clearTimeout(timer);
                    idleWaiters.delete(done);
                    resolve(!pending.length);
                };
                const timer = setTimeout(done, maxMs);
                idleWaiters.add(done);
            });
        },

        getSnapshot: () => snapshot,
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
    };
}

export type SaveQueue = ReturnType<typeof createSaveQueue>;
