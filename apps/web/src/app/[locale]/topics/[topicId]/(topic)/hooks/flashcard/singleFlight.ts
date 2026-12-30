/** Returns a runner that ignores a call made while the previous one is still running. */
export function singleFlight() {
    let busy = false;
    return async (task: () => Promise<unknown>) => {
        if (busy) return;
        busy = true;
        try {
            await task();
        } finally {
            busy = false;
        }
    };
}
