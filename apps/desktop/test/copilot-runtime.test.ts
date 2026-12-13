import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { resolveCopilotRuntimePath } from '../src/service/copilot-runtime';
import { localServiceEnv } from '../src/service/local-service';

const resources = path.resolve('resources');

describe('the Copilot runtime path', () => {
    const where = (isPackaged: boolean, env: NodeJS.ProcessEnv = {}) =>
        resolveCopilotRuntimePath({ isPackaged, resourcesPath: resources, env, platform: 'win32', arch: 'x64' });

    it('is beside the app when packaged, outside app.asar', () => {
        expect(where(true)).toBe(path.join(resources, 'copilot', 'prebuilds', 'win32-x64', 'copilot-runtime.exe'));
    });

    it('is left to the SDK in development, and can be overridden', () => {
        expect(where(false)).toBeUndefined();
        expect(where(true, { DOZU_COPILOT_RUNTIME_PATH: 'r.exe' })).toBe(path.resolve('r.exe'));
    });

    it('reaches the Local Service in its environment', () => {
        const env = (copilotRuntimePath?: string) =>
            localServiceEnv({ port: 1, token: 't', attempt: 1 }, { dataDir: 'd', baseEnv: {}, copilotRuntimePath });

        expect(env('X:\\copilot.exe').DOZU_COPILOT_RUNTIME_PATH).toBe('X:\\copilot.exe');
        expect(env()).not.toHaveProperty('DOZU_COPILOT_RUNTIME_PATH');
    });
});
