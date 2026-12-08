import { InMemoryJobQueue } from './inMemoryJobQueue';
import type { JobQueue } from './jobQueue';

export * from './jobQueue';
export { InMemoryJobQueue } from './inMemoryJobQueue';

/**
 * The Local Service job queue. In-memory until #71 swaps in the pg-boss adapter here.
 * This is the single place that picks an adapter.
 */
export const jobQueue: JobQueue = new InMemoryJobQueue();
