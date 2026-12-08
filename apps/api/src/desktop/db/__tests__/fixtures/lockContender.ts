// Test fixture: one of several processes that try to take the data folder lock at the same instant.
// argv: dataDir startAtMs holdMs. Prints "GOT recovered=<bool>" or "REFUSED", holds the lock, then releases.
import { acquireDataDirLock } from '@/desktop/db/dataDirLock';

const [dataDir, startAt, holdMs] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4])];

(async () => {
    while (Date.now() < startAt) {
        // spin until the shared start time so the contenders really collide
    }
    try {
        const lock = await acquireDataDirLock(dataDir);
        console.log(`GOT recovered=${lock.recoveredStaleLock}`);
        await new Promise(resolve => setTimeout(resolve, holdMs));
        await lock.release();
    } catch (error) {
        console.log(`REFUSED ${(error as Error).name}`);
    }
})();
