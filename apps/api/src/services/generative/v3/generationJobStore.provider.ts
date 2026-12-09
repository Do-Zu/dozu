import { InMemoryGenerationJobStore, type GenerationJobStore } from './generationJobStore';

export type { GenerationJobStore } from './generationJobStore';

/** The one place that picks the store. In-memory until the desktop database is attached (see attachGenerationJobStore). */
let current: GenerationJobStore = new InMemoryGenerationJobStore();

export const generationJobStore: GenerationJobStore = {
    create: (...args) => current.create(...args),
    markRunning: (...args) => current.markRunning(...args),
    markSucceeded: (...args) => current.markSucceeded(...args),
    markFailed: (...args) => current.markFailed(...args),
    get: (...args) => current.get(...args),
};

export function attachGenerationJobStore(store: GenerationJobStore): void {
    current = store;
}
