import { API_KEY_PRESETS, LOCAL_PRESETS, SIGN_IN_PRESETS, type ProviderPreset } from '@/constants/providerPresets';

export interface PresetGroup {
    id: 'sign-in' | 'api-key' | 'local';
    /** The group's heading, a key under `providers`. */
    titleKey: 'empty.signInGroup' | 'empty.apiKeyGroup' | 'empty.localGroup';
    presets: readonly ProviderPreset[];
    /** True when this group cannot be added on this computer. */
    isDisabled: boolean;
}

/**
 * The Providers a Learner can connect, grouped by how they connect. Keys and sign-ins are secrets, so without
 * secret storage only the local runners can be added.
 */
export const getPresetGroups = (signInKinds: readonly string[], hasSecretStorage: boolean): PresetGroup[] => {
    const signInPresets = SIGN_IN_PRESETS.filter((preset) => signInKinds.includes(preset.kind));
    const isDisabled = !hasSecretStorage;
    const groups: PresetGroup[] = [
        { id: 'sign-in', titleKey: 'empty.signInGroup', presets: signInPresets, isDisabled },
        { id: 'api-key', titleKey: 'empty.apiKeyGroup', presets: API_KEY_PRESETS, isDisabled },
        { id: 'local', titleKey: 'empty.localGroup', presets: LOCAL_PRESETS, isDisabled: false },
    ];

    return groups.filter((group) => group.presets.length > 0);
};

/** The first Provider that can be chosen. The local runners can always be, so there is one. */
export const getFirstEnabledPreset = (groups: PresetGroup[]): ProviderPreset =>
    groups.find((group) => !group.isDisabled)?.presets[0] ?? LOCAL_PRESETS[0];
