import type { ProviderPreset } from '@/constants/providerPresets';
import type { CreateConnectionPayload, TestConnectionPayload } from '@/types/ai/providerConnection';

/** What the Learner typed into the add-connection form. Lives in component state only. */
export interface ConnectionFormValues {
    label: string;
    baseUrl: string;
    apiKey: string;
    makeDefault: boolean;
}

export const createEmptyConnectionForm = (preset: ProviderPreset): ConnectionFormValues => ({
    label: '',
    baseUrl: preset.defaultBaseUrl ?? '',
    apiKey: '',
    makeDefault: false,
});

/**
 * Body for POST /api/ai/connections/test. Hosted Providers send kind + key only (their address is fixed);
 * local runners send kind + address, and a key only when the Learner typed one. Empty fields are dropped.
 */
export const buildTestPayload = (preset: ProviderPreset, form: ConnectionFormValues): TestConnectionPayload => {
    const apiKey = form.apiKey.trim();
    const payload: TestConnectionPayload = { kind: preset.kind };

    if (preset.authMode === 'local') {
        const baseUrl = form.baseUrl.trim();
        if (baseUrl) payload.baseUrl = baseUrl;
    }
    if (apiKey) payload.apiKey = apiKey;

    return payload;
};

/** Body for POST /api/ai/connections: the test fields plus a label and, only when ticked, makeDefault. */
export const buildConnectionPayload = (preset: ProviderPreset, form: ConnectionFormValues): CreateConnectionPayload => {
    const label = form.label.trim() || preset.displayName;
    const payload: CreateConnectionPayload = { ...buildTestPayload(preset, form), label };

    if (form.makeDefault) payload.makeDefault = true;

    return payload;
};

/** Hosted Providers need a key; local runners need an address; signing in needs neither. */
export const isConnectionFormComplete = (preset: ProviderPreset, form: ConnectionFormValues): boolean => {
    if (preset.authMode === 'sign-in') return true;
    if (preset.authMode === 'api-key') return form.apiKey.trim().length > 0;
    return form.baseUrl.trim().length > 0;
};
