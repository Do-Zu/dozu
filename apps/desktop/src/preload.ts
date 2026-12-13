// Runs in the renderer before any page script. Exposes the runtime values the static UI cannot know at
// build time: where the Local Service listens and the per-launch token it requires (ADR 0009). Main hands
// them over by IPC, and only to the Dozu UI's top frame (window/launch-config.ts); they are not on the command line.
import { contextBridge, ipcRenderer } from 'electron';

const launch = (ipcRenderer.sendSync('dozu:launch-config') ?? {}) as { apiBase?: string; launchToken?: string };

contextBridge.exposeInMainWorld('dozu', {
    apiBase: launch.apiBase ?? '',
    launchToken: launch.launchToken ?? '',
    platform: process.platform,
    setLocale: (locale: string) => ipcRenderer.send('dozu:set-locale', String(locale)),
    retry: () => ipcRenderer.send('dozu:retry'),
    quit: () => ipcRenderer.send('dozu:quit'),
    // Provider sign-in (signin/signin-ipc.ts). Replies never hold a token.
    signIn: {
        kinds: () => ipcRenderer.invoke('dozu:sign-in:kinds'),
        start: (kind: string) => ipcRenderer.invoke('dozu:sign-in:start', String(kind)),
        cancel: () => ipcRenderer.invoke('dozu:sign-in:cancel'),
        discard: (signInId: string) => ipcRenderer.invoke('dozu:sign-in:discard', String(signInId)),
        onCode: (listener: (code: { userCode: string; verificationUrl: string }) => void) => {
            const forward = (_event: unknown, code: { userCode: string; verificationUrl: string }) => listener(code);
            ipcRenderer.on('dozu:sign-in:code', forward);
            return () => void ipcRenderer.removeListener('dozu:sign-in:code', forward);
        },
    },
});
