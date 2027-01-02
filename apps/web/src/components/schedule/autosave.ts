export type SaveStatus = 'saved' | 'saving' | 'error';

/**
 * Saves the newest value, one request at a time, so that an earlier request can never land after a later one.
 * A value that fails to save is kept for `retry`.
 */
export const createAutosaver = <T>(save: (value: T) => Promise<unknown>, onStatus: (status: SaveStatus) => void) => {
    let pending: { value: T } | null = null;
    let running = false;

    const run = async () => {
        if (running || !pending) return;
        running = true;
        onStatus('saving');
        let failed = false;
        while (pending && !failed) {
            const current: { value: T } = pending;
            pending = null;
            try {
                await save(current.value);
            } catch {
                // A newer value replaces the failed one and is tried straight away.
                if (!pending) {
                    pending = current;
                    failed = true;
                }
            }
        }
        running = false;
        onStatus(failed ? 'error' : 'saved');
    };

    return {
        push: (value: T) => {
            pending = { value };
            return run();
        },
        retry: run,
    };
};
