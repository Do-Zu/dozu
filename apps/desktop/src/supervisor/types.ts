// Contracts of the sidecar supervisor (ADR 0007). The supervisor knows nothing about how a
// process is started: a Launcher turns a spec plus assigned port and token into a running
// process. Today that is a utilityProcess running Node (the Local Service); a Rust or Go
// sidecar is a child_process launcher with a different spec, same supervisor.

export interface LaunchContext {
    /** Loopback port assigned to the sidecar. Stable across restarts. */
    port: number;
    /** Secret shared with the sidecar for this run of the app. */
    token: string;
    /** 1 for the first launch, +1 for every restart or retry. */
    attempt: number;
}

export interface SidecarProcess {
    /** OS process id, when the launcher knows it. */
    readonly pid?: number;
    /** Called once when the process ends, with its exit code (null if killed by signal). */
    onExit(listener: (code: number | null) => void): void;
    /** Ask the process to stop. Must not throw if it is already gone. */
    kill(): void;
}

export type Launcher = (ctx: LaunchContext) => SidecarProcess;

export interface SidecarSpec {
    /** Short name for logs and errors, e.g. "local-service". */
    name: string;
    launch: Launcher;
    /** Path probed on the loopback port until the sidecar answers 200. */
    readinessPath: string;
    /** Header the launch token is sent in during probes. */
    tokenHeader: string;
}

export type SidecarState = 'idle' | 'starting' | 'ready' | 'restarting' | 'failed' | 'stopped';

export interface SidecarInfo {
    name: string;
    state: SidecarState;
    port: number;
    baseUrl: string;
    restarts: number;
    lastError?: string;
}

export interface SupervisorDeps {
    findFreePort(): Promise<number>;
    createToken(): string;
    /** Resolves true only if the sidecar answered the readiness path with this token. */
    probe(url: string, tokenHeader: string, token: string): Promise<boolean>;
    sleep(ms: number): Promise<void>;
}

export interface SupervisorOptions {
    /** Launch attempts allowed for the first start before giving up. */
    maxStartAttempts: number;
    /** Restarts allowed after a crash within `stableAfterMs` of becoming ready. */
    maxRestarts: number;
    /** A run this long without crashing resets the restart budget. */
    stableAfterMs: number;
    /** Wait before restart n (1-based); the last value repeats. */
    backoffMs: readonly number[];
    readyTimeoutMs: number;
    probeIntervalMs: number;
    stopTimeoutMs: number;
    log?: (line: string) => void;
}

export const DEFAULT_SUPERVISOR_OPTIONS: SupervisorOptions = {
    maxStartAttempts: 2,
    maxRestarts: 3,
    stableAfterMs: 60_000,
    backoffMs: [250, 1000, 3000],
    readyTimeoutMs: 30_000,
    probeIntervalMs: 200,
    stopTimeoutMs: 5000,
};

export class SidecarStartError extends Error {
    constructor(
        public readonly sidecar: string,
        message: string,
    ) {
        super(`${sidecar}: ${message}`);
        this.name = 'SidecarStartError';
    }
}

/** start() was cut short by stop(), e.g. the Learner quit while the sidecar was starting. Not a failure. */
export class SidecarStoppedError extends Error {
    constructor(public readonly sidecar: string) {
        super(`${sidecar}: stopped while starting`);
        this.name = 'SidecarStoppedError';
    }
}
