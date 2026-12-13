import path from 'node:path';

/**
 * Where the Local Service finds the Copilot runtime (ADR 0011). Packaged: `<resources>/copilot`, the runtime's
 * platform package as `stage:copilot` copies it, outside app.asar because a program inside it cannot be started.
 * Development: undefined, so the SDK uses its own package in node_modules. DOZU_COPILOT_RUNTIME_PATH overrides both.
 */
export function resolveCopilotRuntimePath(o: {
    isPackaged: boolean;
    resourcesPath: string;
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
    arch?: string;
}): string | undefined {
    const env = o.env ?? process.env;
    if (env.DOZU_COPILOT_RUNTIME_PATH) return path.resolve(env.DOZU_COPILOT_RUNTIME_PATH);
    if (!o.isPackaged) return undefined;
    const platform = o.platform ?? process.platform;
    const name = platform === 'win32' ? 'copilot-runtime.exe' : 'copilot-runtime';
    return path.join(o.resourcesPath, 'copilot', 'prebuilds', `${platform}-${o.arch ?? process.arch}`, name);
}
