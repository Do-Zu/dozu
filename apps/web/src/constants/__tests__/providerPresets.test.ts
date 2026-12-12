import { describe, expect, it } from 'vitest';
import {
    API_KEY_PRESETS,
    LOCAL_PRESETS,
    PROVIDER_PRESETS,
    getKindDisplayName,
    type ProviderPresetId,
} from '../providerPresets';

const ACCEPTED_KINDS = ['openai', 'anthropic', 'google', 'openrouter', 'openai-compatible'];

const presetById = (id: ProviderPresetId) => PROVIDER_PRESETS.find((preset) => preset.id === id);

describe('provider presets', () => {
    it('has a unique id and only kinds the API accepts', () => {
        const ids = PROVIDER_PRESETS.map((preset) => preset.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const preset of PROVIDER_PRESETS) {
            expect(ACCEPTED_KINDS).toContain(preset.kind);
        }
    });

    it('lists the four hosted Providers, each with a fixed address and an API key', () => {
        expect(API_KEY_PRESETS.map((preset) => preset.id)).toEqual(['openai', 'anthropic', 'google', 'openrouter']);
        for (const preset of API_KEY_PRESETS) {
            expect(preset.kind).toBe(preset.id);
            expect(preset.defaultBaseUrl).toBeNull();
        }
    });

    it('lists the local runners with their default addresses', () => {
        expect(LOCAL_PRESETS.map((preset) => [preset.id, preset.defaultBaseUrl])).toEqual([
            ['ollama', 'http://localhost:11434/v1'],
            ['lm-studio', 'http://localhost:1234/v1'],
            ['llama-cpp', 'http://127.0.0.1:9931/v1'],
            ['openai-compatible', null],
        ]);
        for (const preset of LOCAL_PRESETS) {
            expect(preset.kind).toBe('openai-compatible');
        }
    });

    it('warns about the free tier only for Google Gemini', () => {
        const warned = PROVIDER_PRESETS.filter((preset) => preset.showsFreeTierWarning).map((preset) => preset.id);
        expect(warned).toEqual(['google']);
    });

    it('gives every preset a hint key', () => {
        for (const preset of PROVIDER_PRESETS) {
            expect(preset.docsHintKey).toMatch(/^presets\.[A-Za-z]+\.hint$/);
        }
        expect(presetById('openai-compatible')?.authMode).toBe('local');
    });

    it('names a kind by its brand', () => {
        expect(getKindDisplayName('google')).toBe('Google Gemini');
        expect(getKindDisplayName('openai-compatible')).toBe('Other OpenAI-compatible');
    });
});
