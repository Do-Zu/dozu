/**
 * Asks for the due cards now and then every `intervalMs`, until some arrive or the returned function is called.
 * A failed request is tried again at the next turn.
 */
export function watchDueCards<T>(fetchDue: () => Promise<T[]>, onDue: (cards: T[]) => void, intervalMs: number) {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function ask() {
        try {
            const cards = await fetchDue();
            if (stopped) return;
            if (cards.length > 0) return onDue(cards);
        } catch {
            if (stopped) return;
        }
        timer = setTimeout(ask, intervalMs);
    }

    void ask();
    return () => {
        stopped = true;
        clearTimeout(timer);
    };
}
