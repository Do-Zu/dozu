// Runs in the renderer before any page script. Exposes the one runtime value the static UI
// cannot know at build time: where the Local Service listens (ADR 0009).
import { contextBridge, ipcRenderer } from 'electron';

const arg = (name: string): string => {
    const prefix = `--dozu-${name}=`;
    return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length) ?? '';
};

contextBridge.exposeInMainWorld('dozu', {
    apiBase: arg('api-base'),
    launchToken: arg('launch-token'),
    platform: process.platform,
    setLocale: (locale: string) => ipcRenderer.send('dozu:set-locale', String(locale)),
    retry: () => ipcRenderer.send('dozu:retry'),
    quit: () => ipcRenderer.send('dozu:quit'),
});
