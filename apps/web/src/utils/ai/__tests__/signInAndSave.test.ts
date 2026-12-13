import { describe, expect, it, vi } from 'vitest';
import { PROVIDER_PRESETS } from '@/constants/providerPresets';
import type { SignInReply } from '@/lib/desktop-target';
import { signInAndSave } from '../signInAndSave';

const preset = PROVIDER_PRESETS.find((candidate) => candidate.id === 'chatgpt')!;
const form = { label: '  ', baseUrl: '', apiKey: '', makeDefault: true };
const connection = { id: 'sign-in-1' } as never;

const bridgeReplying = (reply: SignInReply) => ({
    start: vi.fn().mockResolvedValue(reply),
    discard: vi.fn().mockResolvedValue(undefined),
});

describe('signInAndSave', () => {
    it('creates the connection for the sign-in, named after the Provider', async () => {
        const bridge = bridgeReplying({ ok: true, signInId: 'sign-in-1' });
        const save = vi.fn().mockResolvedValue({ ok: true, value: connection });

        await expect(signInAndSave(bridge, preset, form, save)).resolves.toEqual({ ok: true, connection });

        expect(bridge.start).toHaveBeenCalledWith('chatgpt');
        expect(save).toHaveBeenCalledWith({
            kind: 'chatgpt',
            label: 'ChatGPT',
            signInId: 'sign-in-1',
            makeDefault: true,
        });
        expect(bridge.discard).not.toHaveBeenCalled();
    });

    it('saves nothing when the sign-in does not finish', async () => {
        const bridge = bridgeReplying({ ok: false, error: 'cancelled' });
        const save = vi.fn();

        await expect(signInAndSave(bridge, preset, form, save)).resolves.toMatchObject({
            ok: false,
            step: 'sign-in',
            error: 'cancelled',
        });
        expect(save).not.toHaveBeenCalled();
    });

    it('discards the sign-in when the connection cannot be created', async () => {
        const bridge = bridgeReplying({ ok: true, signInId: 'sign-in-1' });
        const save = vi.fn().mockResolvedValue({ ok: false, error: { message: 'no models' } });

        await expect(signInAndSave(bridge, preset, form, save)).resolves.toEqual({
            ok: false,
            step: 'save',
            message: 'no models',
        });
        expect(bridge.discard).toHaveBeenCalledWith('sign-in-1');
    });
});
