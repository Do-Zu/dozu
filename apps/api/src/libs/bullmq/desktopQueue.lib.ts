import { Pool } from 'pg';
import type { Processor, QueueOptions, WorkerOptions } from 'bullmq-desktop';
import { dbConfig } from '@/config/db.config';
import { isDesktopRuntime } from '@/config/runtimePaths.config';
import logger from '@/utils/logger';

const QUEUE_SCHEMA = 'bullmq';

const createProvider = async () => {
    const { createPostgresBackend, withBackend, runMigrations } = await import('bullmq-desktop');
    const { Queue, Worker, QueueEvents } = withBackend(createPostgresBackend);
    const connection = new Pool({
        connectionString: dbConfig.connectionString,
        application_name: 'dozu-desktop-queue',
        // BullMQ uses its default schema with a supplied pool. Every checked-out
        // connection, including LISTEN sessions, must use the same namespace.
        options: `-c search_path=${QUEUE_SCHEMA} -c statement_timeout=30000 -c lock_timeout=5000`,
        max: 6,
        connectionTimeoutMillis: 3000,
        keepAlive: true,
    });
    const reportError = (error: Error) => logger.error(`Desktop queue error: ${error.name}`);
    connection.on('error', reportError);

    try {
        const client = await connection.connect();
        try {
            await runMigrations(client, QUEUE_SCHEMA);
        } finally {
            client.release();
        }
    } catch (error) {
        await connection.end();
        throw error;
    }

    const workers = new Set<{ close(): Promise<void> }>();
    const clients = new Set<{ close(): Promise<void> }>();
    let closing: Promise<void> | undefined;

    const track = <T extends { close(): Promise<void>; on(event: 'error', listener: (error: Error) => void): unknown }>(
        resources: Set<{ close(): Promise<void> }>, resource: T,
    ): T => {
        resource.on('error', reportError);
        resources.add(resource);
        return resource;
    };

    const assertOpen = () => {
        if (closing) throw new Error('The desktop queue is shutting down');
    };

    return {
        createQueue<D, R>(name: string, options: Omit<QueueOptions, 'connection'> = {}) {
            assertOpen();
            return track(clients, new Queue<D, R>(name, { ...options, connection }));
        },
        createWorker<D, R>(name: string, processor: Processor<D, R>, options: Omit<WorkerOptions, 'connection'> = {}) {
            assertOpen();
            return track(workers, new Worker<D, R>(name, processor, { ...options, connection }));
        },
        createQueueEvents<R>(name: string) {
            assertOpen();
            return track(clients, new QueueEvents<R>(name, { connection }));
        },
        close() {
            closing ??= (async () => {
                const workerResults = await Promise.allSettled([...workers].map(worker => worker.close()));
                const clientResults = await Promise.allSettled([...clients].map(client => client.close()));
                await connection.end();
                const failures = [...workerResults, ...clientResults].filter(result => result.status === 'rejected');
                if (failures.length) throw new Error('The desktop queue did not shut down cleanly');
            })();
            return closing;
        },
    };
};

let provider: ReturnType<typeof createProvider> | undefined;

export const startDesktopQueueProvider = () => {
    if (!isDesktopRuntime) throw new Error('The PostgreSQL queue is available only in the desktop API');
    provider ??= createProvider().catch(error => {
        provider = undefined;
        throw error;
    });
    return provider;
};

export const stopDesktopQueueProvider = async () => {
    const running = await provider?.catch(() => undefined);
    await running?.close();
};
