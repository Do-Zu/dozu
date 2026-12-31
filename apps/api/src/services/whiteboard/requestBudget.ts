import { appendFileSync, existsSync, readFileSync } from 'node:fs';

/**
 * A hard limit on requests to a Provider, kept in code: `take` runs before every request and refuses the one past the
 * limit, so no run can go over it by mistake. A request counts when it is taken, whether or not it works.
 */

export class RequestBudgetError extends Error {
    constructor(used: number, limit: number) {
        super(`The request budget is spent: ${used} of ${limit} requests used.`);
        this.name = 'RequestBudgetError';
    }
}

/** Where the count lives. One entry per request taken. */
export interface BudgetStore {
    count(): number;
    append(note: string): void;
}

export const createMemoryBudgetStore = (): BudgetStore => {
    let count = 0;
    return { count: () => count, append: () => void count++ };
};

/** One line of JSON per request, so a new process goes on from the count of the last. */
export function createFileBudgetStore(file: string): BudgetStore {
    return {
        count: () => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).length : 0),
        append: note => appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), note }) + '\n'),
    };
}

export function createRequestBudget(options: { limit: number; store: BudgetStore }) {
    const { limit, store } = options;
    return {
        limit,
        used: () => store.count(),
        left: () => Math.max(0, limit - store.count()),
        /** Counts one request. Throws `RequestBudgetError`, and counts nothing, when none is left. */
        take(note: string): void {
            const used = store.count();
            if (used >= limit) throw new RequestBudgetError(used, limit);
            store.append(note);
        },
    };
}

export type RequestBudget = ReturnType<typeof createRequestBudget>;
