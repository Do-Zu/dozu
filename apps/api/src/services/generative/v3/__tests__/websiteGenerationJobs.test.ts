import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';
import { SwitchableJobQueue } from '@/libs/queue/switchableJobQueue';
import { startWebsiteGenerationJobs } from '../startWebsiteGenerationJobs';
import { InMemoryGenerationJobStore, type GenerationJobStore } from '../generationJobStore';

jest.setTimeout(120_000);

const freePort = () =>
    new Promise<number>(resolve => {
        const probe = net.createServer().listen(0, '127.0.0.1', () => {
            const { port } = probe.address() as net.AddressInfo;
            probe.close(() => resolve(port));
        });
    });

const waitFor = async (check: () => boolean | Promise<boolean>) => {
    for (let i = 0; i < 600; i++) {
        if (await check()) return;
        await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error('condition not met in time');
};

describe('Website startup of generation jobs on its Postgres', () => {
    it('creates the job table, attaches the store and the queue, and jobs run', async () => {
        const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-web-queue-'));
        const pglite = await PGlite.create({ dataDir });
        const server = new PGLiteSocketServer({ db: pglite, port: await freePort(), host: '127.0.0.1', maxConnections: 10 });
        await server.start();
        const connectionString = `postgres://postgres:postgres@${server.getServerConn()}/postgres`;
        const pool = new Pool({ connectionString, max: 2 });

        const queue = new SwitchableJobQueue();
        let store: GenerationJobStore = new InMemoryGenerationJobStore();
        const settled: string[] = [];
        queue.work('web-demo', async (payload: { n: number }) => payload.n * 2);
        queue.onSettled('web-demo', (id, outcome) => settled.push(`${id}:${outcome.state}`));

        try {
            await startWebsiteGenerationJobs({
                db: drizzle(pool),
                connection: { connectionString, max: 4 },
                queue,
                attachStore: next => (store = next),
                // pg-boss on a connection string is exercised by pgBossJobQueue.test.ts (it cannot load inside jest).
                createQueue: () => new InMemoryJobQueue(),
            });

            const id = await queue.enqueue('web-demo', { n: 4 }, { id: '0b9a1b52-5f0e-4a38-9d0e-0c2f6d7a1e11' });
            await waitFor(() => settled.length === 1);
            expect(settled).toEqual([`${id}:succeeded`]);
            expect(await queue.status(id)).toMatchObject({ state: 'succeeded', result: 8 });

            await store.create(id, 'QUIZ');
            const rows = await pool.query('select state from generation_jobs');
            expect(rows.rows).toEqual([{ state: 'queued' }]);
        } finally {
            await queue.stop();
            await pool.end();
            await server.stop();
            await pglite.close();
            fs.rmSync(dataDir, { recursive: true, force: true });
        }
    });
});
