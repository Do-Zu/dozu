/* eslint-disable no-undef */
import { MemoryCache } from '@/libs/cache/memoryCache';
import { RateLimitManager } from '../rateLimitManager';
import { LlmRequestCounters } from '../requestCounters';

describe('LlmRequestCounters', () => {
    let now = 0;
    let counters: LlmRequestCounters;

    beforeEach(() => {
        now = 0;
        counters = new LlmRequestCounters(new MemoryCache({ maxEntries: 50, now: () => now }));
    });

    it('starts at zero and counts requests per key in the minute and day windows', () => {
        expect(counters.read(1, 2, 3)).toEqual({ minute: 0, day: 0 });

        counters.record(1, 2, 3);
        counters.record(1, 2, 3);
        counters.record(1, 9, 3);

        expect(counters.read(1, 2, 3)).toEqual({ minute: 2, day: 2 });
        expect(counters.read(1, 9, 3)).toEqual({ minute: 1, day: 1 });
    });

    it('lets the minute window roll over while the day keeps counting', () => {
        counters.record(1, 2, 3);
        now += 61_000;
        counters.record(1, 2, 3);

        expect(counters.read(1, 2, 3)).toEqual({ minute: 1, day: 2 });
    });

    it('forgets everything after the day window', () => {
        counters.record(1, 2, 3);
        now += 86_400_001;
        expect(counters.read(1, 2, 3)).toEqual({ minute: 0, day: 0 });
    });
});

describe('RateLimitManager cooldown', () => {
    let now = 0;
    let manager: RateLimitManager;

    beforeEach(() => {
        now = 0;
        manager = new RateLimitManager({ cooldownDurationSeconds: 60 }, new MemoryCache({ maxEntries: 50, now: () => now }));
    });

    it('marks a model as cooling down until the cooldown ends', async () => {
        expect(await manager.isModelInCooldown(1, 2, 3)).toBe(false);

        await manager.markModelAsRateLimited(1, 2, 3, 'Too Many Requests');
        expect(await manager.isModelInCooldown(1, 2, 3)).toBe(true);
        expect(await manager.getRateLimitInfo(1, 2, 3)).toMatchObject({ modelId: 2, providerId: 1, apiKeyId: 3 });

        now += 60_001;
        expect(await manager.isModelInCooldown(1, 2, 3)).toBe(false);
        expect(await manager.getRateLimitInfo(1, 2, 3)).toBeNull();
    });

    it('can clear a cooldown by hand', async () => {
        await manager.markModelAsRateLimited(1, 2, 3);
        await manager.clearRateLimitCooldown(1, 2, 3);
        expect(await manager.isModelInCooldown(1, 2, 3)).toBe(false);
    });
});
