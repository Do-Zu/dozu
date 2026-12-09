// Test fixture: one of several processes that try to take the data folder lock at the same instant.
// argv: dataDir. Protocol over stdin/stdout, so no wall-clock timing is involved:
//   prints READY once started, waits for a "go" line, then tries the lock and prints
//   "GOT pid=<pid> recovered=<bool>" or "REFUSED <error name>". Holds the lock until a "stop" line (or stdin closing), then releases.
import { acquireDataDirLock } from '@/desktop/db/dataDirLock';

const dataDir = process.argv[2];

const lines: string[] = [];
const waiters: Array<() => void> = [];
let closed = false;
let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
    buffer += chunk;
    let at: number;
    while ((at = buffer.indexOf('\n')) >= 0) {
        lines.push(buffer.slice(0, at).trim());
        buffer = buffer.slice(at + 1);
    }
    waiters.splice(0).forEach(wake => wake());
});
process.stdin.on('end', () => {
    closed = true;
    waiters.splice(0).forEach(wake => wake());
});
const waitForLine = async (expected: string) => {
    while (!lines.includes(expected) && !closed) {
        await new Promise<void>(resolve => waiters.push(resolve));
    }
};

(async () => {
    console.log('READY');
    await waitForLine('go');
    try {
        const lock = await acquireDataDirLock(dataDir);
        console.log(`GOT pid=${process.pid} recovered=${lock.recoveredStaleLock}`);
        await waitForLine('stop');
        await lock.release();
    } catch (error) {
        console.log(`REFUSED ${(error as Error).name}`);
    }
})();
