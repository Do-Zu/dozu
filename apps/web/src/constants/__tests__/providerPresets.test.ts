import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
    API_KEY_PRESETS,
    LOCAL_PRESETS,
    PROVIDER_PRESETS,
    SIGN_IN_PRESETS,
    findPreset,
    getKindDisplayName,
} from '../providerPresets';

const apiProviders = path.resolve(__dirname, '../../../../api/src/ai/providers');
const apiSource = fs
    .readdirSync(apiProviders)
    .filter((file) => file.endsWith('.ts'))
    .map((file) => fs.readFileSync(path.join(apiProviders, file), 'utf8'))
    .join('\n');

describe('provider presets', () => {
    it('has a unique id and only kinds the Local Service defines', () => {
        const ids = PROVIDER_PRESETS.map((preset) => preset.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const preset of PROVIDER_PRESETS) {
            expect(preset.kind).toBe(preset.id);
            // the two packages share no module, so look for the kind in the definitions' source
            expect(apiSource).toContain(`'${preset.kind}'`);
        }
    });

    it('lists the four hosted Providers, each with a fixed address and an API key', () => {
        expect(API_KEY_PRESETS.map((preset) => preset.id)).toEqual(['openai', 'anthropic', 'google', 'openrouter']);
        for (const preset of API_KEY_PRESETS) expect(preset.defaultBaseUrl).toBeNull();
    });

    it('lists the local runners with their default addresses', () => {
        expect(LOCAL_PRESETS.map((preset) => [preset.id, preset.defaultBaseUrl])).toEqual([
            ['ollama', 'http://localhost:11434/v1'],
            ['lm-studio', 'http://localhost:1234/v1'],
            ['llama-cpp', 'http://127.0.0.1:9931/v1'],
            ['openai-compatible', null],
        ]);
    });

    it('lists the sign-in Providers', () => {
        expect(SIGN_IN_PRESETS.map((preset) => preset.id)).toEqual(['chatgpt', 'copilot']);
    });

    it('warns where the Provider may train on what is sent', () => {
        const warned = PROVIDER_PRESETS.filter((preset) => preset.warningKey).map((preset) => preset.id);
        expect(warned).toEqual(['copilot', 'google']);
    });

    it('has text in every language for every key a preset names', () => {
        const messages = path.resolve(__dirname, '../../../messages');
        for (const locale of ['en', 'vi']) {
            const { providers } = JSON.parse(fs.readFileSync(path.join(messages, locale, 'providers.json'), 'utf8'));
            const lookup = (key: string) =>
                key
                    .split('.')
                    .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], providers);
            for (const preset of PROVIDER_PRESETS) {
                for (const key of [preset.docsHintKey, preset.warningKey]) {
                    if (key) expect(typeof lookup(key), `${locale}: ${key}`).toBe('string');
                }
            }
        }
    });

    it('names a kind by its brand', () => {
        expect(getKindDisplayName('google')).toBe('Google Gemini');
        expect(getKindDisplayName('openai-compatible')).toBe('Other OpenAI-compatible');
        expect(getKindDisplayName('from-a-newer-version')).toBe('from-a-newer-version');
        expect(findPreset('ollama')?.authMode).toBe('local');
    });
});
