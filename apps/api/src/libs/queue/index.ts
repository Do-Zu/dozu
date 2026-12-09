import { isDesktopMode } from '@/config/desktop.config';
import { InMemoryJobQueue } from './inMemoryJobQueue';
import { SwitchableJobQueue } from './switchableJobQueue';

export * from './jobQueue';
export { InMemoryJobQueue } from './inMemoryJobQueue';
export { PgBossJobQueue } from './pgBossJobQueue';
export { SwitchableJobQueue } from './switchableJobQueue';

/**
 * The Local Service job queue, and the single place that picks an adapter. In the Desktop App it stays unattached until
 * startDesktopDatabase attaches pg-boss on the opened database (jobs then survive a restart). The Website's development
 * build has no desktop database and keeps jobs in memory.
 */
export const jobQueue = new SwitchableJobQueue();

if (!isDesktopMode()) void jobQueue.attach(new InMemoryJobQueue());
