import type { ProviderPreset } from '@/constants/providerPresets';
import type {
    ConnectionView,
    CreateConnectionPayload,
    TestConnectionPayload,
    UpdateConnectionPayload,
} from '@/types/ai/providerConnection';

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

type SavedConnection = Pick<ConnectionView, 'label' | 'baseUrl'>;

/**
 * Body for PATCH /api/ai/connections/:id: only what differs from the saved connection, trimmed. A blank field is
 * left out, and a key is always new (the saved one is never read back).
 */
export const buildUpdatePayload = (saved: SavedConnection, changes: UpdateConnectionPayload): UpdateConnectionPayload => {
    const label = changes.label?.trim();
    const baseUrl = changes.baseUrl?.trim();
    const apiKey = changes.apiKey?.trim();
    const payload: UpdateConnectionPayload = {};

    if (label && label !== saved.label) payload.label = label;
    if (baseUrl && baseUrl !== saved.baseUrl) payload.baseUrl = baseUrl;
    if (apiKey) payload.apiKey = apiKey;

    return payload;
};

export const canSaveName = (saved: SavedConnection, label: string): boolean =>
    buildUpdatePayload(saved, { label }).label !== undefined;

/** An address can be saved when it changed, or with a key. A blank one never: the key alone would keep the old one. */
export const canSaveAddress = (saved: SavedConnection, baseUrl: string, apiKey: string): boolean =>
    baseUrl.trim().length > 0 && Object.keys(buildUpdatePayload(saved, { baseUrl, apiKey })).length > 0;
