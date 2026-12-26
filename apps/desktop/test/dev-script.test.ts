import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// `pnpm dev` must never open the app on a Local Service built from older source: the UI then calls endpoints that
// service does not have, and a lesson's Quiz tab only says "Could not load the quiz."
const script = path.join(__dirname, '..', 'scripts', 'dev.cjs');
const stub = path.join(__dirname, 'fixtures', 'stub-dev-launch.cjs');

let tmp: string;
beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-dev-script-'));
});
afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
});

function runDev(env: Record<string, string> = {}) {
    const log = path.join(tmp, 'steps.log');
    const inherited = { ...process.env };
    delete inherited.DOZU_API_ENTRY;
    delete inherited.DOZU_UI_URL;
    const run = spawnSync(process.execPath, ['-r', stub, script], {
        env: { ...inherited, DOZU_STUB_LOG: log, ...env },
        encoding: 'utf8',
    });
    const steps = fs
        .readFileSync(log, 'utf8')
        .trim()
        .split('\n')
        .map((line) => (JSON.parse(line) as { step: string }).step);
    return { status: run.status, steps };
}

describe('pnpm dev', () => {
    it('builds the Local Service before it opens the app', () => {
        const { status, steps } = runDev();
        expect(status).toBe(0);
        expect(steps).toEqual(['compile-main', 'build-local-service', 'open-electron']);
    });

    it('does not open the app when the Local Service fails to build', () => {
        const { status, steps } = runDev({ DOZU_STUB_BUILD_STATUS: '2' });
        expect(status).toBe(2);
        expect(steps).not.toContain('open-electron');
    });

    it('leaves a Local Service named by DOZU_API_ENTRY as it is', () => {
        const { steps } = runDev({ DOZU_API_ENTRY: path.join(tmp, 'service.cjs') });
        expect(steps).toEqual(['compile-main', 'open-electron']);
    });
});
