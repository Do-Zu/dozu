import { SwitchableJobQueue } from './switchableJobQueue';

export * from './jobQueue';
export { InMemoryJobQueue } from './inMemoryJobQueue';
export { PgBossJobQueue } from './pgBossJobQueue';
export { SwitchableJobQueue } from './switchableJobQueue';

/**
 * The job queue services hold. It stays unattached until startup attaches pg-boss on the app database: the Desktop App
 * in startDesktopDatabase (its PGlite), the Website in startWebsiteGenerationJobs (its Postgres). Jobs then survive a
 * restart. Tests attach InMemoryJobQueue instead.
 */
export const jobQueue = new SwitchableJobQueue();
