import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { CopilotClient } from '@microsoft/copilot-sdk';

/** What the Copilot Provider uses of the SDK's client. */
export type CopilotClientLike = Pick<CopilotClient, 'createSession' | 'deleteSession' | 'rpc' | 'forceStop'>;

export interface RunningCopilot {
    client: CopilotClientLike;
    /** An empty folder of Dozu's own: the only place a session is told it works in. */
    workingDirectory: string;
}

export interface CopilotRuntime {
    /** The running runtime, started on first use. */
    connect(): Promise<RunningCopilot>;
    /** Throws the runtime away after it stopped answering; the next `connect` starts another. */
    reset(): void;
}

/** What the runtime process needs from our environment. Nothing of ours is passed on: no launch token, no dev keys. */
const PASSED_ON = [
    'SystemRoot',
    'SystemDrive',
    'windir',
    'TEMP',
    'TMP',
    'TMPDIR',
    'HOME',
    'USERPROFILE',
    'APPDATA',
    'LOCALAPPDATA',
    'PATH',
    'HTTP_PROXY',
    'HTTPS_PROXY',
    'NO_PROXY',
    'http_proxy',
    'https_proxy',
    'no_proxy',
    'NODE_EXTRA_CA_CERTS',
];

export function runtimeEnv(env: NodeJS.ProcessEnv): Record<string, string> {
    const passed: Record<string, string> = { COPILOT_TELEMETRY_DISABLED: 'true' };
    for (const name of PASSED_ON) {
        const value = env[name];
        if (value !== undefined) passed[name] = value;
    }
    return passed;
}

/**
 * The bundled Copilot runtime as one child process, shared by every request (ADR 0011). `DOZU_COPILOT_RUNTIME_PATH`
 * points at it in the packaged app; without it the SDK finds its own platform package in node_modules.
 *
 * The runtime writes each prompt into its folder until the session is deleted, so the folder is emptied before every
 * start: a crash leaves nothing behind for longer than until the next one.
 */
export function createCopilotRuntime(env: NodeJS.ProcessEnv = process.env): CopilotRuntime {
    let running: Promise<RunningCopilot> | undefined;

    const start = async (): Promise<RunningCopilot> => {
        // loaded on first use: nobody without a Copilot connection pays for it
        const { CopilotClient, RuntimeConnection } = await import('@microsoft/copilot-sdk');

        const base = env.DOZU_DATA_DIR
            ? path.join(env.DOZU_DATA_DIR, 'copilot')
            : await fs.mkdtemp(path.join(os.tmpdir(), 'dozu-copilot-'));
        // a file still held by a runtime that is on its way out must not stop the new one
        await fs.rm(base, { recursive: true, force: true }).catch(() => undefined);
        const baseDirectory = path.join(base, 'state');
        const workingDirectory = path.join(base, 'work');
        await fs.mkdir(baseDirectory, { recursive: true });
        await fs.mkdir(workingDirectory, { recursive: true });

        const client = new CopilotClient({
            // every optional feature of the agent is off unless a session asks for it
            mode: 'empty',
            runtime: RuntimeConnection.forSpawnedStdio({
                path: env.DOZU_COPILOT_RUNTIME_PATH || undefined,
                baseDirectory,
                workingDirectory,
                env: runtimeEnv(env),
            }),
            // only the token a request brings: never a `gh` or Copilot CLI sign-in found on this computer
            github: { useLoggedInUser: false },
            observability: { logLevel: 'none' },
        });
        await client.start();
        return { client, workingDirectory };
    };

    return {
        connect() {
            running ??= start().catch(error => {
                running = undefined;
                throw error;
            });
            return running;
        },

        reset() {
            const old = running;
            running = undefined;
            void old?.then(({ client }) => client.forceStop()).catch(() => undefined);
        },
    };
}
