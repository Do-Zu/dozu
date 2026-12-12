import type { ProviderPreset } from '@/constants/providerPresets';
import type { ProviderActionResult } from '@/hooks/ai/useProviderConnections';
import type { DozuSignIn, SignInFailure } from '@/lib/desktop-target';
import type { ConnectionView, CreateConnectionPayload } from '@/types/ai/providerConnection';
import type { ConnectionFormValues } from './buildConnectionPayload';

export type SignInOutcome =
    | { ok: true; connection: ConnectionView }
    | { ok: false; step: 'sign-in'; error: SignInFailure; message?: string }
    | { ok: false; step: 'save'; message: string };

/**
 * Signs in through the Desktop App, then asks the Local Service to create the connection for what it signed in to.
 * A connection that cannot be created takes its sign-in back out.
 */
export const signInAndSave = async (
    bridge: Pick<DozuSignIn, 'start' | 'discard'>,
    preset: ProviderPreset,
    form: ConnectionFormValues,
    save: (payload: CreateConnectionPayload) => Promise<ProviderActionResult<ConnectionView>>,
): Promise<SignInOutcome> => {
    const reply = await bridge.start(preset.kind);
    if (!reply.ok) return { ok: false, step: 'sign-in', error: reply.error, message: reply.message };

    const payload: CreateConnectionPayload = {
        kind: preset.kind,
        label: form.label.trim() || preset.displayName,
        signInId: reply.signInId,
    };
    if (form.makeDefault) payload.makeDefault = true;

    const result = await save(payload);
    if (result.ok) return { ok: true, connection: result.value };

    await bridge.discard(reply.signInId);
    return { ok: false, step: 'save', message: result.error.message };
};
