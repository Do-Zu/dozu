import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { SHUTDOWN_MESSAGE } from '../src/supervisor/launchers';

// The two packages share no module, so pin the message both sides use.
describe('shutdown message', () => {
    it('is the one the Local Service listens for', () => {
        const service = fs.readFileSync(path.resolve(__dirname, '../../api/src/desktop/db/shutdown.ts'), 'utf8');
        expect(service).toContain(`SHUTDOWN_MESSAGE = '${SHUTDOWN_MESSAGE}'`);
    });
});
