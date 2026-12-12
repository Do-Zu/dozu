import { PROVIDER_PRESETS, type ProviderAuthMode, type ProviderPreset } from './providers';

export { PROVIDER_PRESETS, type ProviderAuthMode, type ProviderPreset };

const byAuthMode = (authMode: ProviderAuthMode): readonly ProviderPreset[] =>
    PROVIDER_PRESETS.filter((preset) => preset.authMode === authMode);

export const API_KEY_PRESETS = byAuthMode('api-key');
export const LOCAL_PRESETS = byAuthMode('local');
/** Offered only for the kinds the Desktop App can sign in to (see useSignInKinds). */
export const SIGN_IN_PRESETS = byAuthMode('sign-in');

export const findPreset = (kind: string): ProviderPreset | undefined =>
    PROVIDER_PRESETS.find((preset) => preset.kind === kind);

/** Brand name of a saved connection's kind. */
export const getKindDisplayName = (kind: string): string => findPreset(kind)?.displayName ?? kind;
