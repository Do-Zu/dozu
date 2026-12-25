import { useCallback, useEffect, useState } from 'react';

export type QuizLoad<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: T };

/** Reads something once it is shown. `load` must keep its identity between renders. */
export function useQuizLoad<T>(load: () => Promise<T>) {
    const [state, setState] = useState<QuizLoad<T>>({ status: 'loading' });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        setState({ status: 'loading' });
        load().then(
            (data) => !cancelled && setState({ status: 'ready', data }),
            () => !cancelled && setState({ status: 'error' }),
        );
        return () => {
            cancelled = true;
        };
    }, [load, attempt]);

    const retry = useCallback(() => setAttempt((n) => n + 1), []);
    return { state, retry };
}
