import path from 'node:path';
import { LaunchContext, SidecarSpec } from '../supervisor/types';
import { LOOPBACK } from '../supervisor/defaults';
import { ChildMessageHandler, UtilityProcessApi, utilityProcessLauncher } from '../supervisor/launchers';

export const LAUNCH_TOKEN_HEADER = 'x-dozu-launch-token';

/** Where the built Local Service entry point lives. DOZU_API_ENTRY overrides it (tests, packaging). */
export function resolveLocalServiceEntry(appPath: string, env: NodeJS.ProcessEnv = process.env): string {
    if (env.DOZU_API_ENTRY) return path.resolve(env.DOZU_API_ENTRY);
    return path.resolve(appPath, '..', 'api', 'dist', 'index.js');
}

export interface LocalServiceOptions {
    utilityProcess: UtilityProcessApi;
    entry: string;
    dataDir: string;
    log: (line: string) => void;
    /** Extra CORS origins, e.g. a Next dev server in `dev` mode. */
    extraOrigins?: string[];
    baseEnv?: NodeJS.ProcessEnv;
    /** Handles messages from the service (Provider secret requests, ADR 0010), bound to each child that is launched. */
    onMessage?: ChildMessageHandler;
}

/** Environment the Local Service is started with. Pure, so it is tested. */
export function localServiceEnv(ctx: LaunchContext, o: Pick<LocalServiceOptions, 'dataDir' | 'extraOrigins' | 'baseEnv'>): Record<string, string> {
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(o.baseEnv ?? process.env)) if (typeof v === 'string') env[k] = v;
    return {
        ...env,
        NODE_ENV: 'production',
        HOST: LOOPBACK,
        PORT: String(ctx.port),
        DOZU_DESKTOP: '1',
        DOZU_DATA_DIR: o.dataDir,
        DOZU_LAUNCH_TOKEN: ctx.token,
        ALLOWED_ORIGINS: (o.extraOrigins ?? []).join(','),
    };
}

/** The Local Service (apps/api) as a sidecar: a Node entry point inside a utilityProcess. */
export function localServiceSpec(o: LocalServiceOptions): SidecarSpec {
    return {
        name: 'local-service',
        readinessPath: '/health',
        tokenHeader: LAUNCH_TOKEN_HEADER,
        launch: utilityProcessLauncher(
            o.utilityProcess,
            o.entry,
            (ctx) => ({ env: localServiceEnv(ctx, o), cwd: o.dataDir }),
            o.log,
            'local-service',
            o.onMessage,
        ),
    };
}
