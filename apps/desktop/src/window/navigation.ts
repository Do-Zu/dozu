const APP = new URL('app://dozu');

/**
 * Pages the app window may navigate to by itself. Compared by parsed origin, not by prefix, so
 * http://localhost:3000.evil.com and :30001 do not match a dev URL of http://localhost:3000.
 * data: pages (the error screen) are only ever loaded by main, which does not go through
 * will-navigate, so a page-initiated navigation to data: is refused.
 */
export function isAllowedNavigation(url: string, devUiUrl?: string): boolean {
    let target: URL;
    try {
        target = new URL(url);
    } catch {
        return false;
    }
    // custom schemes have an opaque origin in URL, so compare scheme and host
    if (target.protocol === APP.protocol && target.host === APP.host) return true;
    if (devUiUrl) {
        try {
            return target.origin === new URL(devUiUrl).origin;
        } catch {
            return false;
        }
    }
    return false;
}
