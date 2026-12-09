// Test fixture: a stand-in Local Service that owns the data folder and runs the pg-boss JobQueue on it.
// Run through tsx by pgBossJobQueue.test.ts; not a test itself.
//   argv: <dataDir> <scenario> <retries>
//   hang    : enqueue job "hang" whose handler never returns (the test kills this process)
//   resume  : register the same handler (now it succeeds) and wait for the job to settle
//   fail    : handler always throws
//   ok      : handler succeeds
import { openDesktopDatabase } from '@/desktop/db/desktopDatabase';
import { PgBossJobQueue } from '@/libs/queue/pgBossJobQueue';

const [dataDir, scenario, retriesArg] = process.argv.slice(2);
const retries = Number(retriesArg ?? 1);
const JOB_ID = '11111111-2222-4333-8444-555555555555';

(async () => {
    const database = await openDesktopDatabase({ dataDir, backup: false });
    const queue = new PgBossJobQueue(database.client, { pollingIntervalSeconds: 0.5 });
    console.log(`opened pid=${process.pid}`);

    const settled = new Promise<void>(resolve => {
        queue.onSettled('demo', (id, outcome) => {
            console.log(`settled ${id} ${JSON.stringify(outcome)}`);
            resolve();
        });
    });

    queue.work('demo', async (payload: { n: number }, ctx) => {
        console.log(`started attempt=${ctx.attempt}`);
        if (scenario === 'hang') await new Promise(() => undefined);
        if (scenario === 'fail') throw new Error('provider said no');
        return { doubled: payload.n * 2 };
    });

    if (scenario === 'hang' || scenario === 'fail' || scenario === 'ok') {
        await queue.enqueue('demo', { n: 21 }, { id: JOB_ID, retries, backoffMs: 1000 });
        console.log('enqueued');
    }
    if (scenario !== 'hang') {
        await settled;
        console.log(`status ${JSON.stringify(await queue.status(JOB_ID))}`);
        await queue.stop();
        await database.close();
        console.log('closed');
    }
})().catch(error => {
    console.log(`FAILED ${error?.stack ?? error}`);
    process.exit(3);
});
