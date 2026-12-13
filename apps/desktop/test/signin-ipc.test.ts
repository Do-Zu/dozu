import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { registerSignInIpc, SIGN_IN_CHANNELS } from '../src/signin/signin-ipc';

function setup() {
    const handlers = new Map<string, (event: never, ...args: unknown[]) => unknown>();
    const controller = {
        kinds: vi.fn(() => ['fake']),
        start: vi.fn(async (_kind: unknown, host: { showCode(c: object): void; openInBrowser(u: string): Promise<void> }) => {
            host.showCode({ userCode: 'AB-12', verificationUrl: 'https://example.com/device' });
            await host.openInBrowser('https://example.com/device');
            return { ok: true as const, signInId: 'id' };
        }),
        cancel: vi.fn(),
        discard: vi.fn(async () => undefined),
    };
    const openExternal = vi.fn(async () => undefined);
    const writeClipboard = vi.fn();
    registerSignInIpc({
        ipcMain: { handle: (channel, listener) => void handlers.set(channel, listener as never) },
        controller,
        openExternal,
        writeClipboard,
    });
    const mainFrame = { url: 'app://dozu/en/setting/providers' };
    const sender = { mainFrame, send: vi.fn() };
    const call = (channel: string, frame: unknown = mainFrame, arg?: unknown) =>
        handlers.get(channel)!({ sender, senderFrame: frame } as never, arg);
    return { call, sender, controller, openExternal, writeClipboard };
}

describe('sign-in IPC', () => {
    it('shows a device code in the UI, copies it and opens the page', async () => {
        const { call, sender, openExternal, writeClipboard } = setup();

        await call(SIGN_IN_CHANNELS.start, undefined, 'fake');

        expect(writeClipboard).toHaveBeenCalledWith('AB-12');
        expect(sender.send).toHaveBeenCalledWith(SIGN_IN_CHANNELS.code, {
            userCode: 'AB-12',
            verificationUrl: 'https://example.com/device',
        });
        expect(openExternal).toHaveBeenCalledWith('https://example.com/device');
    });

    it('answers only the Dozu UI top frame', () => {
        const { call, controller } = setup();

        expect(() => call(SIGN_IN_CHANNELS.kinds, { url: 'app://dozu/en' })).toThrow(/Dozu UI/);
        expect(() => call(SIGN_IN_CHANNELS.start, null)).toThrow(/Dozu UI/);
        expect(controller.start).not.toHaveBeenCalled();
    });

    it('uses the same channel names as the preload', () => {
        const preload = fs.readFileSync(path.resolve(__dirname, '../src/preload.ts'), 'utf8');
        for (const channel of Object.values(SIGN_IN_CHANNELS)) expect(preload).toContain(`'${channel}'`);
    });
});
