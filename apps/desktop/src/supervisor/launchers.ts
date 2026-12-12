import { spawn } from 'node:child_process';
import type { LaunchContext, Launcher, SidecarProcess } from './types';

export interface ProcessRecipe {
    /** Environment for the process; the caller adds the port and token it expects. */
    env: Record<string, string>;
    cwd?: string;
}

/** The slice of Electron's utilityProcess the launcher needs, so it can be faked in tests. */
export interface UtilityProcessApi {
    fork(
        modulePath: string,
        args: string[],
        options: { env: Record<string, string>; cwd?: string; stdio?: 'pipe' | 'inherit' | 'ignore'; serviceName?: string },
    ): {
        on(event: 'exit', listener: (code: number) => void): unknown;
        on(event: 'message', listener: (message: unknown) => void): unknown;
        kill(): boolean;
        postMessage(message: unknown): void;
        pid?: number;
        stdout?: NodeJS.ReadableStream | null;
        stderr?: NodeJS.ReadableStream | null;
    };
}

/** Message the Desktop App posts to a utilityProcess Local Service to make it shut down cleanly. */
export const SHUTDOWN_MESSAGE = 'dozu:shutdown';
/** Posted by a Local Service that handles SHUTDOWN_MESSAGE. Until then it is killed, not waited for. */
export const SHUTDOWN_SUPPORTED_MESSAGE = 'dozu:shutdown-supported';

type Sink = (line: string) => void;

/**
 * Handles a message from a utilityProcess child (anything other than SHUTDOWN_SUPPORTED_MESSAGE). `reply` posts to
 * that same child. The launcher creates the binding again for every child it forks, so a restarted service never
 * has its answers sent to the previous, dead one.
 */
export type ChildMessageHandler = (message: unknown, reply: (message: unknown) => void) => void | Promise<void>;

export function pipeLines(stream: NodeJS.ReadableStream | null | undefined, sink: Sink) {
    if (!stream) return;
    let buf = '';
    stream.on('data', (chunk: Buffer) => {
        buf += chunk.toString('utf8');
        let i: number;
        while ((i = buf.indexOf('\n')) >= 0) {
            sink(buf.slice(0, i).replace(/\r$/, ''));
            buf = buf.slice(i + 1);
        }
    });
    // a crashing sidecar often dies mid-line: keep the last output, it is the cause
    stream.on('end', () => {
        if (buf) sink(buf.replace(/\r$/, ''));
        buf = '';
    });
}

/** A Node entry point run inside an Electron utilityProcess (the Local Service). */
export function utilityProcessLauncher(
    api: UtilityProcessApi,
    entry: string,
    recipe: (ctx: LaunchContext) => ProcessRecipe,
    log: Sink = () => {},
    name = 'local-service',
    onMessage?: ChildMessageHandler,
): Launcher {
    return (ctx): SidecarProcess => {
        const r = recipe(ctx);
        const child = api.fork(entry, [], { env: r.env, cwd: r.cwd, stdio: 'pipe', serviceName: name });
        pipeLines(child.stdout, (l) => log(`[${name}] ${l}`));
        pipeLines(child.stderr, (l) => log(`[${name}] ${l}`));
        let supportsShutdown = false;
        const reply = (message: unknown) => {
            try {
                child.postMessage(message);
            } catch {
                // the child is gone; its replacement asks again
            }
        };
        child.on('message', (message) => {
            if ((message as { type?: string } | null)?.type === SHUTDOWN_SUPPORTED_MESSAGE) {
                supportsShutdown = true;
                return;
            }
            if (!onMessage) return;
            try {
                // only the failure is logged, never the message: it may carry a secret
                void Promise.resolve(onMessage(message, reply)).catch(() => log(`[${name}] message handler failed`));
            } catch {
                log(`[${name}] message handler failed`);
            }
        });
        const requestStop = () => {
            try {
                child.postMessage({ type: SHUTDOWN_MESSAGE });
            } catch {
                // already gone
            }
        };
        return {
            get pid() {
                return child.pid;
            },
            onExit: (listener) => void child.on('exit', (code) => listener(code)),
            kill: () => void child.kill(),
            // utilityProcess.kill() is a hard terminate on Windows; a service that announced support closes its
            // database first. One that did not (it never registered the handler) is killed at once, not waited on.
            get requestStop() {
                return supportsShutdown ? requestStop : undefined;
            },
        };
    };
}

/** A native executable (a future Rust or Go sidecar) or any command, run as a child process. */
export function childProcessLauncher(
    command: string,
    args: string[],
    recipe: (ctx: LaunchContext) => ProcessRecipe,
    log: Sink = () => {},
    name = 'sidecar',
): Launcher {
    return (ctx): SidecarProcess => {
        const r = recipe(ctx);
        const child = spawn(command, args, { env: r.env, cwd: r.cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        pipeLines(child.stdout, (l) => log(`[${name}] ${l}`));
        pipeLines(child.stderr, (l) => log(`[${name}] ${l}`));
        return {
            pid: child.pid,
            onExit: (listener) => {
                let done = false;
                const once = (code: number | null) => { if (!done) { done = true; listener(code); } };
                child.on('exit', once);
                child.on('error', () => once(null)); // spawn failure: treat as an exit
            },
            kill: () => void child.kill(),
        };
    };
}
