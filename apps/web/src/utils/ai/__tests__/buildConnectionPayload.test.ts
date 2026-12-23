import { describe, expect, it } from 'vitest';
import { PROVIDER_PRESETS } from '@/constants/providerPresets';
import {
    buildConnectionPayload,
    buildTestPayload,
    buildUpdatePayload,
    canSaveAddress,
    canSaveName,
    createEmptyConnectionForm,
    isConnectionFormComplete,
} from '../buildConnectionPayload';

const presetById = (id: string) => {
    const preset = PROVIDER_PRESETS.find((candidate) => candidate.id === id);
    if (!preset) throw new Error(`Unknown preset ${id}`);
    return preset;
};

const ACCEPTED_FIELDS = ['kind', 'label', 'baseUrl', 'apiKey', 'makeDefault'];

describe('buildConnectionPayload', () => {
    it('trims the key and the label for a hosted Provider and sends no address', () => {
        const payload = buildConnectionPayload(presetById('openai'), {
            label: '  Work account  ',
            baseUrl: 'http://ignored.example/v1',
            apiKey: '  sk-test-123  ',
            makeDefault: false,
        });

        expect(payload).toEqual({ kind: 'openai', label: 'Work account', apiKey: 'sk-test-123' });
    });

    it('falls back to the preset name when the label is blank', () => {
        const payload = buildConnectionPayload(presetById('anthropic'), {
            label: '   ',
            baseUrl: '',
            apiKey: 'key',
            makeDefault: false,
        });

        expect(payload.label).toBe('Anthropic');
    });

    it('drops the key of a local runner when none was typed', () => {
        const preset = presetById('ollama');
        const payload = buildConnectionPayload(preset, { ...createEmptyConnectionForm(preset), apiKey: '   ' });

        expect(payload).toEqual({
            kind: 'ollama',
            label: 'Ollama',
            baseUrl: 'http://localhost:11434/v1',
        });
        expect('apiKey' in payload).toBe(false);
    });

    it('keeps an optional key and trims the address for a local runner', () => {
        const payload = buildConnectionPayload(presetById('openai-compatible'), {
            label: 'Office server',
            baseUrl: '  http://192.168.1.20:8080/v1  ',
            apiKey: ' secret ',
            makeDefault: false,
        });

        expect(payload).toEqual({
            kind: 'openai-compatible',
            label: 'Office server',
            baseUrl: 'http://192.168.1.20:8080/v1',
            apiKey: 'secret',
        });
    });

    it('sends makeDefault only when it is ticked', () => {
        const preset = presetById('openrouter');
        const base = { label: '', baseUrl: '', apiKey: 'key' };

        expect('makeDefault' in buildConnectionPayload(preset, { ...base, makeDefault: false })).toBe(false);
        expect(buildConnectionPayload(preset, { ...base, makeDefault: true }).makeDefault).toBe(true);
    });

    it('never includes a field the API does not accept', () => {
        for (const preset of PROVIDER_PRESETS) {
            const payload = buildConnectionPayload(preset, {
                label: 'x',
                baseUrl: 'http://localhost:1/v1',
                apiKey: 'key',
                makeDefault: true,
            });
            for (const field of Object.keys(payload)) {
                expect(ACCEPTED_FIELDS).toContain(field);
            }
            expect(Object.values(payload).every((value) => value !== '' && value !== undefined)).toBe(true);
        }
    });
});

describe('buildTestPayload', () => {
    it('has no label and no makeDefault', () => {
        const payload = buildTestPayload(presetById('google'), {
            label: 'x',
            baseUrl: '',
            apiKey: ' key ',
            makeDefault: true,
        });

        expect(payload).toEqual({ kind: 'google', apiKey: 'key' });
    });
});

describe('isConnectionFormComplete', () => {
    it('needs a key for a hosted Provider', () => {
        const preset = presetById('openai');
        expect(isConnectionFormComplete(preset, { ...createEmptyConnectionForm(preset), apiKey: '  ' })).toBe(false);
        expect(isConnectionFormComplete(preset, { ...createEmptyConnectionForm(preset), apiKey: 'k' })).toBe(true);
    });

    it('needs an address, not a key, for a local runner', () => {
        const generic = presetById('openai-compatible');
        expect(isConnectionFormComplete(generic, createEmptyConnectionForm(generic))).toBe(false);
        expect(isConnectionFormComplete(generic, { ...createEmptyConnectionForm(generic), baseUrl: 'http://x/v1' })).toBe(
            true,
        );

        const ollama = presetById('ollama');
        expect(isConnectionFormComplete(ollama, createEmptyConnectionForm(ollama))).toBe(true);
    });
});

describe('changing a saved connection', () => {
    const saved = { label: 'Ollama', baseUrl: 'http://localhost:11434/v1' };

    it('sends only what changed, trimmed', () => {
        expect(
            buildUpdatePayload(saved, { label: '  Home Ollama  ', baseUrl: 'http://localhost:11434/v1' }),
        ).toEqual({ label: 'Home Ollama' });
        expect(buildUpdatePayload(saved, { apiKey: '  sk-test-456  ' })).toEqual({ apiKey: 'sk-test-456' });
        expect(buildUpdatePayload(saved, { baseUrl: ' http://localhost:8000/v1 ', apiKey: '' })).toEqual({
            baseUrl: 'http://localhost:8000/v1',
        });
    });

    it('sends no blank field', () => {
        expect(buildUpdatePayload(saved, { label: '   ', baseUrl: '', apiKey: '  ' })).toEqual({});
    });

    it('offers to save a name only when it is new and not blank', () => {
        expect(canSaveName(saved, 'Ollama')).toBe(false);
        expect(canSaveName(saved, ' Ollama ')).toBe(false);
        expect(canSaveName(saved, '  ')).toBe(false);
        expect(canSaveName(saved, 'Home')).toBe(true);
    });

    it('offers to save an address that changed, or the same one with a key', () => {
        expect(canSaveAddress(saved, saved.baseUrl, '')).toBe(false);
        expect(canSaveAddress(saved, 'http://localhost:8000/v1', '')).toBe(true);
        expect(canSaveAddress(saved, saved.baseUrl, 'sk-test')).toBe(true);
        expect(canSaveAddress(saved, '  ', 'sk-test')).toBe(false);
    });
});
