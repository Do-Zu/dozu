// Code that differs in the Desktop App build. The Desktop App is built with DOZU_TARGET=desktop
// (apps/web/next.config.js exposes it as NEXT_PUBLIC_DOZU_TARGET); the Website build is unchanged.
export const IS_DESKTOP_TARGET = process.env.NEXT_PUBLIC_DOZU_TARGET === 'desktop';

type DozuBridge = { apiBase?: string; launchToken?: string };

/** Set by the Desktop App's preload: where the Local Service listens, chosen at launch. */
export const getDozuBridge = (): DozuBridge | undefined =>
    typeof globalThis === 'undefined' ? undefined : (globalThis as { dozu?: DozuBridge }).dozu;

/** pdf.js worker: bundled with the app in the Desktop build (works offline), CDN otherwise. */
export const pdfWorkerSrc = (pdfjsVersion: string): string =>
    IS_DESKTOP_TARGET ? '/pdf.worker.min.mjs' : `//unpkg.com/pdfjs-dist@${pdfjsVersion}/build/pdf.worker.min.mjs`;

/**
 * Absolute URL for an API path that code writes as a relative `/api/...` fetch. In the Desktop
 * App the page lives at app://dozu, so a relative path would never reach the Local Service.
 */
export const apiUrl = (path: string): string => {
    const base = getDozuBridge()?.apiBase;
    return IS_DESKTOP_TARGET && base ? `${base.replace(/\/+$/, '')}${path}` : path;
};
