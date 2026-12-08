import type { EventEmitter } from 'node:events';

/** Must equal SHUTDOWN_MESSAGE in apps/desktop/src/supervisor/launchers.ts (two packages, no shared module). */
export const SHUTDOWN_MESSAGE = 'dozu:shutdown';

/**
 * The Local Service runs as an Electron utilityProcess; `process.parentPort` is its channel to the Desktop App.
 * When the Learner quits, the Desktop App posts SHUTDOWN_MESSAGE and waits (up to a limit) for the process to
 * exit, so the database gets its exit backup and the data folder lock is released. Pass `process.parentPort`
 * (undefined outside Electron, in which case this does nothing).
 */
export function closeDatabaseOnShutdownMessage(
    port: Pick<EventEmitter, 'on'> | undefined,
    close: () => Promise<void>,
    exit: (code: number) => void = code => process.exit(code),
): void {
    if (!port) return;
    let started = false;
    port.on('message', (event: { data?: { type?: string } }) => {
        if (event?.data?.type !== SHUTDOWN_MESSAGE || started) return;
        started = true;
        close().then(
            () => exit(0),
            () => exit(1),
        );
    });
}
