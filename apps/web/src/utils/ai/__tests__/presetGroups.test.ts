import { describe, expect, it } from 'vitest';

import { getFirstEnabledPreset, getPresetGroups } from '../presetGroups';

const idsOf = (signInKinds: string[], hasSecretStorage: boolean) =>
    getPresetGroups(signInKinds, hasSecretStorage).map((group) => ({
        id: group.id,
        presets: group.presets.map((preset) => preset.id),
        isDisabled: group.isDisabled,
    }));

describe('the groups of Providers a Learner can connect', () => {
    it('leaves out signing in where the app offers none', () => {
        expect(idsOf([], true)).toEqual([
            { id: 'api-key', presets: ['openai', 'anthropic', 'google', 'openrouter'], isDisabled: false },
            { id: 'local', presets: ['ollama', 'lm-studio', 'llama-cpp', 'openai-compatible'], isDisabled: false },
        ]);
    });

    it('puts signing in first, with only the kinds the app can sign in to', () => {
        expect(idsOf(['copilot'], true)[0]).toEqual({ id: 'sign-in', presets: ['copilot'], isDisabled: false });
    });

    it('disables what needs a stored secret where secrets cannot be encrypted, and never the local runners', () => {
        expect(idsOf(['copilot'], false).map(({ id, isDisabled }) => [id, isDisabled])).toEqual([
            ['sign-in', true],
            ['api-key', true],
            ['local', false],
        ]);
    });

    it.each([
        { signInKinds: ['copilot'], hasSecretStorage: true, first: 'copilot' },
        { signInKinds: [], hasSecretStorage: true, first: 'openai' },
        { signInKinds: ['copilot'], hasSecretStorage: false, first: 'ollama' },
    ])('opens on $first, the first one that can be chosen', ({ signInKinds, hasSecretStorage, first }) => {
        expect(getFirstEnabledPreset(getPresetGroups(signInKinds, hasSecretStorage)).id).toBe(first);
    });
});
