/* eslint-disable no-undef */
import { MemoryCache, NoopCache } from '../memoryCache';

describe('MemoryCache', () => {
    let now = 0;
    const clock = () => now;

    beforeEach(() => {
        now = 1_000;
    });

    it('returns undefined for a key that was never set', () => {
        const cache = new MemoryCache({ maxEntries: 10, now: clock });
        expect(cache.get('missing')).toBeUndefined();
    });

    it('returns a value until its ttl has elapsed, then drops it', () => {
        const cache = new MemoryCache({ maxEntries: 10, now: clock });
        cache.set('k', { a: 1 }, 5_000);

        now += 4_999;
        expect(cache.get('k')).toEqual({ a: 1 });

        now += 1;
        expect(cache.get('k')).toBeUndefined();
        expect(cache.size()).toBe(0);
    });

    it('stays bounded: evicts the least recently used entry when full', () => {
        const cache = new MemoryCache({ maxEntries: 2, now: clock });
        cache.set('a', 1, 10_000);
        cache.set('b', 2, 10_000);
        cache.get('a'); // a is now more recent than b
        cache.set('c', 3, 10_000);

        expect(cache.size()).toBe(2);
        expect(cache.get('b')).toBeUndefined();
        expect(cache.get('a')).toBe(1);
        expect(cache.get('c')).toBe(3);
    });

    it('prefers evicting expired entries over live ones', () => {
        const cache = new MemoryCache({ maxEntries: 2, now: clock });
        cache.set('old', 1, 100);
        cache.set('live', 2, 10_000);
        now += 200;
        cache.set('new', 3, 10_000);

        expect(cache.get('live')).toBe(2);
        expect(cache.get('new')).toBe(3);
    });

    it('deletes every key under a prefix', () => {
        const cache = new MemoryCache({ maxEntries: 10, now: clock });
        cache.set('schedule:1:a', 1, 10_000);
        cache.set('schedule:1:b', 2, 10_000);
        cache.set('schedule:2:a', 3, 10_000);

        cache.delete('schedule:1:');

        expect(cache.get('schedule:1:a')).toBeUndefined();
        expect(cache.get('schedule:1:b')).toBeUndefined();
        expect(cache.get('schedule:2:a')).toBe(3);
    });

    it('counts inside a fixed window that starts at the first increment', () => {
        const cache = new MemoryCache({ maxEntries: 10, now: clock });

        expect(cache.increment('rpm', 60_000)).toBe(1);
        now += 30_000;
        expect(cache.increment('rpm', 60_000)).toBe(2);

        now += 30_000; // window opened at t=0 is over
        expect(cache.increment('rpm', 60_000)).toBe(1);
    });

    it('rejects a non-positive size', () => {
        expect(() => new MemoryCache({ maxEntries: 0 })).toThrow();
    });
});

describe('NoopCache', () => {
    it('never remembers anything, so callers must not depend on a hit', () => {
        const cache = new NoopCache();
        cache.set('k', 1, 1_000);
        expect(cache.get('k')).toBeUndefined();
        expect(cache.increment('k', 1_000)).toBe(1);
        expect(cache.increment('k', 1_000)).toBe(1);
    });
});
