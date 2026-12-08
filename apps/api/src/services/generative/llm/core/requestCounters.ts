import { cache as defaultCache, type Cache } from '@/libs/cache/memoryCache';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/**
 * Per-provider/model/key request counters used to rotate through models.
 * In memory: losing them on restart only means the next window starts fresh.
 */
export class LlmRequestCounters {
    constructor(private readonly cache: Cache = defaultCache) {}

    private keys(providerId: number | undefined, modelId: number | undefined, apiKeyId: number | undefined) {
        return {
            minute: `llm:rpm:${providerId}:${modelId}:${apiKeyId}`,
            day: `llm:rpd:${providerId}:${modelId}:${apiKeyId}`,
        };
    }

    read(providerId: number | undefined, modelId: number | undefined, apiKeyId: number | undefined): { minute: number; day: number } {
        const keys = this.keys(providerId, modelId, apiKeyId);
        return {
            minute: this.cache.get<number>(keys.minute) ?? 0,
            day: this.cache.get<number>(keys.day) ?? 0,
        };
    }

    record(providerId: number | undefined, modelId: number | undefined, apiKeyId: number | undefined): void {
        const keys = this.keys(providerId, modelId, apiKeyId);
        this.cache.increment(keys.minute, MINUTE_MS);
        this.cache.increment(keys.day, DAY_MS);
    }
}

export const llmRequestCounters = new LlmRequestCounters();
