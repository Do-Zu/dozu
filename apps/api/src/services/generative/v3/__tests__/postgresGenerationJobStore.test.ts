import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { DrizzleGenerationJobStore } from '../drizzleGenerationJobStore';

jest.setTimeout(120_000);

const JOB = '0b9a1b52-5f0e-4a38-9d0e-0c2f6d7a1e11';

const freePort = () =>
    new Promise<number>(resolve => {
        const probe = net.createServer().listen(0, '127.0.0.1', () => {
            const { port } = probe.address() as net.AddressInfo;
            probe.close(() => resolve(port));
        });
    });

// A PGlite behind a socket stands in for the Website's Postgres: the store gets a node-postgres Drizzle handle.
let dataDir: string;
let pglite: PGlite;
let server: PGLiteSocketServer;
let pool: Pool;
let db: NodePgDatabase;

beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-web-'));
    pglite = await PGlite.create({ dataDir });
    server = new PGLiteSocketServer({ db: pglite, port: await freePort(), host: '127.0.0.1', maxConnections: 5 });
    await server.start();
    pool = new Pool({ connectionString: `postgres://postgres:postgres@${server.getServerConn()}/postgres`, max: 2 });
    db = drizzle(pool);
});

afterEach(async () => {
    await pool.end();
    await server.stop();
    await pglite.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('generation jobs stored in the Website database', () => {
    it('creates its table when it is missing, and again without harm', async () => {
        await DrizzleGenerationJobStore.ensureTable(db);
        await DrizzleGenerationJobStore.ensureTable(db);

        const store = new DrizzleGenerationJobStore(db);
        await store.create(JOB, 'QUIZ');
        expect(await store.get(JOB)).toEqual({ jobId: JOB, type: 'QUIZ', state: 'queued', attempts: 0 });
    });

    it('keeps a job through running to its result, and the reason when one fails', async () => {
        await DrizzleGenerationJobStore.ensureTable(db);
        const store = new DrizzleGenerationJobStore(db);

        await store.create(JOB, 'FLASH_CARD');
        await store.markRunning(JOB, 2);
        await store.markSucceeded(JOB, [{ front: 'a' }]);
        expect(await store.get(JOB)).toMatchObject({ state: 'succeeded', attempts: 2, result: [{ front: 'a' }] });

        await store.markFailed(JOB, 'provider said no');
        expect(await store.get(JOB)).toMatchObject({ state: 'failed', error: 'provider said no' });
    });
});
