import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { SHUTDOWN_MESSAGE, SHUTDOWN_SUPPORTED_MESSAGE, utilityProcessLauncher, UtilityProcessApi } from '../src/supervisor/launchers';

// A Local Service that never registered the shutdown handler (the old one) must be killed straight away,
// not waited on for gracefulStopMs, so the launcher only offers requestStop once the service announced support.
const fakeApi = () => {
    const child = Object.assign(new EventEmitter(), { posted: [] as unknown[], pid: 1, stdout: null, stderr: null, kill: () => true, postMessage(m: unknown) { this.posted.push(m); } });
    const api = { fork: () => child } as unknown as UtilityProcessApi;
    const proc = utilityProcessLauncher(api, 'entry.js', () => ({ env: {} }))({ port: 1, token: 't', attempt: 1 });
    return { child, proc };
};

describe('utilityProcessLauncher requestStop', () => {
    it('is not offered until the service announces it handles the shutdown message', () => {
        const { proc } = fakeApi();
        expect(proc.requestStop).toBeUndefined();
    });

    it('posts the shutdown message once the service has announced support', () => {
        const { child, proc } = fakeApi();
        child.emit('message', { type: SHUTDOWN_SUPPORTED_MESSAGE });
        expect(proc.requestStop).toBeTypeOf('function');
        proc.requestStop!();
        expect(child.posted).toEqual([{ type: SHUTDOWN_MESSAGE }]);
    });

    it('ignores other messages', () => {
        const { child, proc } = fakeApi();
        child.emit('message', { type: 'something else' });
        expect(proc.requestStop).toBeUndefined();
    });
});
