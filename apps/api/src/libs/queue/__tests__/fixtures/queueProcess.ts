// Test fixture: a stand-in Local Service that owns the data folder and runs the pg-boss JobQueue on it.
// Run through tsx by pgBossJobQueue.test.ts; not a test itself.
//   argv: <dataDir> <scenario> <retries> <backend>
//   backend: pglite (the Desktop App: the desktop database handle) | postgres (the Website: a connection string; a
//            PGlite behind a socket stands in for the Postgres server)
//   hang    : enqueue job "hang" whose handler never returns (the test kills this process)
//   resume  : register the same handler (now it succeeds) and wait for the job to settle
//   fail    : handler always throws
//   ok      : handler succeeds
import net from 'node:net';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { openDesktopDatabase } from '@/desktop/db/desktopDatabase';
import { PgBossJobQueue } from '@/libs/queue/pgBossJobQueue';

const [dataDir, scenario, retriesArg, backend = 'pglite'] = process.argv.slice(2);

const freePort = () =>
    new Promise<number>(resolve => {
        const probe = net.createServer().listen(0, '127.0.0.1', () => {
            const { port } = probe.address() as net.AddressInfo;
            probe.close(() => resolve(port));
        });
    });

/** Both backends expose the same two things the scenario needs: a queue and a way to shut everything down. */
async function openBackend(): Promise<{ queue: PgBossJobQueue; close: () => Promise<void> }> {
    if (backend === 'pglite') {
        const database = await openDesktopDatabase({ dataDir, backup: false });
        return { queue: new PgBossJobQueue(database.client, { pollingIntervalSeconds: 0.5 }), close: () => database.close() };
    }
    const db = await PGlite.create({ dataDir: path.join(dataDir, 'wire') });
    const server = new PGLiteSocketServer({ db, port: await freePort(), host: '127.0.0.1', maxConnections: 10 });
    await server.start();
    const queue = new PgBossJobQueue(
        { connectionString: `postgres://postgres:postgres@${server.getServerConn()}/postgres`, max: 4 },
        { pollingIntervalSeconds: 0.5 }
    );
    return {
        queue,
        close: async () => {
            await server.stop();
            await db.close();
        },
    };
}
const retries = Number(retriesArg ?? 1);
const JOB_ID = '11111111-2222-4333-8444-555555555555';

(async () => {
    const { queue, close } = await openBackend();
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
        await close();
        console.log('closed');
    }
})().catch(error => {
    console.log(`FAILED ${error?.stack ?? error}`);
    process.exit(3);
});
