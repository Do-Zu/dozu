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

/** Folder of the embedding model inside the app (ADR 0006); the Local Service verifies its files by SHA256. */
export const EMBEDDING_MODEL_FOLDER = 'paraphrase-multilingual-MiniLM-L12-v2';

/**
 * Where the Local Service finds the embedding model. Packaged: `<resources>/models/<model>`, shipped beside the app
 * (packaging is #86). Development: undefined, so the service uses its own `apps/api/models/<model>` (filled by
 * `pnpm --filter api-services model:fetch`). DOZU_EMBEDDING_MODEL_DIR overrides both.
 */
export function resolveEmbeddingModelDir(o: { isPackaged: boolean; resourcesPath: string; env?: NodeJS.ProcessEnv }): string | undefined {
    const env = o.env ?? process.env;
    if (env.DOZU_EMBEDDING_MODEL_DIR) return path.resolve(env.DOZU_EMBEDDING_MODEL_DIR);
    return o.isPackaged ? path.join(o.resourcesPath, 'models', EMBEDDING_MODEL_FOLDER) : undefined;
}

export interface LocalServiceOptions {
    utilityProcess: UtilityProcessApi;
    entry: string;
    dataDir: string;
    log: (line: string) => void;
    /** The embedding model folder (resolveEmbeddingModelDir); unset, the service uses its development folder. */
    embeddingModelDir?: string;
    /** The Copilot runtime program (resolveCopilotRuntimePath); unset, the SDK finds its own. */
    copilotRuntimePath?: string;
    /** Extra CORS origins, e.g. a Next dev server in `dev` mode. */
    extraOrigins?: string[];
    baseEnv?: NodeJS.ProcessEnv;
    /** Handles messages from the service (Provider secret requests, ADR 0010), bound to each child that is launched. */
    onMessage?: ChildMessageHandler;
}

/** Environment the Local Service is started with. Pure, so it is tested. */
export function localServiceEnv(ctx: LaunchContext, o: Pick<LocalServiceOptions, 'dataDir' | 'extraOrigins' | 'baseEnv' | 'embeddingModelDir' | 'copilotRuntimePath'>): Record<string, string> {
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
        ...(o.embeddingModelDir ? { DOZU_EMBEDDING_MODEL_DIR: o.embeddingModelDir } : {}),
        ...(o.copilotRuntimePath ? { DOZU_COPILOT_RUNTIME_PATH: o.copilotRuntimePath } : {}),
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
