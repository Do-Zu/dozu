/* eslint-disable no-unused-vars */
/**
 * Cache - disposable values only (ADR 0002).
 *
 * Correctness must never depend on a hit: anything a Learner created or would
 * miss after a restart belongs in the database, not here. The Local Service
 * uses the in-process `MemoryCache`; `NoopCache` exists for tests.
 */
export interface Cache {
    get<T>(key: string): T | undefined;
    set<T>(key: string, value: T, ttlMs: number): void;
    /** Delete every key that starts with `prefix`. */
    delete(prefix: string): void;
    /** Add one to a counter whose window opens at its first increment and lasts `ttlMs`. Returns the new count. */
    increment(key: string, ttlMs: number): number;
}

interface Entry {
    value: unknown;
    expiresAt: number;
}

export interface MemoryCacheOptions {
    maxEntries: number;
    now?: () => number;
}

/** Bounded in-process LRU with a per-entry TTL. */
export class MemoryCache implements Cache {
    // A Map iterates in insertion order, so the first key is the least recently used.
    private readonly entries = new Map<string, Entry>();
    private readonly maxEntries: number;
    private readonly now: () => number;

    constructor({ maxEntries, now = Date.now }: MemoryCacheOptions) {
        if (!Number.isInteger(maxEntries) || maxEntries < 1) {
            throw new Error('MemoryCache maxEntries must be a positive integer');
        }
        this.maxEntries = maxEntries;
        this.now = now;
    }

    get<T>(key: string): T | undefined {
        const entry = this.entries.get(key);
        if (!entry) return undefined;

        if (entry.expiresAt <= this.now()) {
            this.entries.delete(key);
            return undefined;
        }

        // Re-insert to mark as most recently used.
        this.entries.delete(key);
        this.entries.set(key, entry);
        return entry.value as T;
    }

    set<T>(key: string, value: T, ttlMs: number): void {
        this.entries.delete(key);
        this.entries.set(key, { value, expiresAt: this.now() + ttlMs });
        this.trim();
    }

    delete(prefix: string): void {
        for (const key of [...this.entries.keys()]) {
            if (key.startsWith(prefix)) this.entries.delete(key);
        }
    }

    increment(key: string, ttlMs: number): number {
        const current = this.get<number>(key);
        if (current === undefined) {
            this.set(key, 1, ttlMs);
            return 1;
        }

        // Keep the original window: do not extend the expiry.
        const entry = this.entries.get(key)!;
        entry.value = current + 1;
        return current + 1;
    }

    size(): number {
        return this.entries.size;
    }

    private trim(): void {
        if (this.entries.size <= this.maxEntries) return;

        const now = this.now();
        for (const [key, entry] of this.entries) {
            if (entry.expiresAt <= now) this.entries.delete(key);
        }

        while (this.entries.size > this.maxEntries) {
            const oldest = this.entries.keys().next().value as string;
            this.entries.delete(oldest);
        }
    }
}

/** Remembers nothing. Lets tests prove callers do not rely on a hit. */
export class NoopCache implements Cache {
    get<T>(_key: string): T | undefined {
        return undefined;
    }
    set<T>(_key: string, _value: T, _ttlMs: number): void {}
    delete(_prefix: string): void {}
    increment(_key: string, _ttlMs: number): number {
        return 1;
    }
}

/** Shared process-wide cache for regenerable values (schedule memo, model cooldowns, LLM request counters). */
export const cache: Cache = new MemoryCache({ maxEntries: 1000 });
