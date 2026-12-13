import { isAllowedNavigation } from '../window/navigation';
import type { createSignInController } from './signin-controller';
import type { DeviceCode } from './types';

/** The IPC channels of sign-in. The preload (preload.ts) repeats these names: it cannot import app modules. */
export const SIGN_IN_CHANNELS = {
    kinds: 'dozu:sign-in:kinds',
    start: 'dozu:sign-in:start',
    cancel: 'dozu:sign-in:cancel',
    discard: 'dozu:sign-in:discard',
    code: 'dozu:sign-in:code',
} as const;

interface SenderLike {
    mainFrame: unknown;
    send(channel: string, payload: unknown): void;
}
interface InvokeEventLike {
    sender: SenderLike;
    senderFrame: { url: string } | null;
}

export function registerSignInIpc(options: {
    ipcMain: { handle(channel: string, listener: (event: InvokeEventLike, ...args: unknown[]) => unknown): void };
    controller: ReturnType<typeof createSignInController>;
    openExternal(url: string): Promise<void>;
    writeClipboard(text: string): void;
    devUiUrl?: string;
}): void {
    const { ipcMain, controller, openExternal, writeClipboard, devUiUrl } = options;

    // Only the Dozu UI's top frame may sign the Learner in or out, as for the launch token.
    const handle = (channel: string, run: (event: InvokeEventLike, arg: unknown) => unknown) =>
        ipcMain.handle(channel, (event, arg) => {
            const frame = event.senderFrame;
            if (!frame || frame !== event.sender.mainFrame || !isAllowedNavigation(frame.url, devUiUrl)) {
                throw new Error('Sign-in is only available to the Dozu UI');
            }
            return run(event, arg);
        });

    handle(SIGN_IN_CHANNELS.kinds, () => controller.kinds());
    handle(SIGN_IN_CHANNELS.start, (event, kind) =>
        controller.start(kind, {
            openInBrowser: async (url) => {
                if (!url.startsWith('https://')) throw new Error('A sign-in page must use https');
                await openExternal(url);
            },
            showCode: ({ userCode, verificationUrl }: DeviceCode) => {
                writeClipboard(userCode);
                event.sender.send(SIGN_IN_CHANNELS.code, { userCode, verificationUrl });
            },
        }),
    );
    handle(SIGN_IN_CHANNELS.cancel, () => controller.cancel());
    handle(SIGN_IN_CHANNELS.discard, (_event, signInId) => controller.discard(signInId));
}
