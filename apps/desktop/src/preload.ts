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
});
