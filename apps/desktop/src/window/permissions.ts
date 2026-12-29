import { APP_ORIGIN } from '../protocol/app-protocol';

/** What the UI may use: the camera/microphone (recording a material, voice input) and writing to the clipboard. */
const UI_PERMISSIONS = ['media', 'clipboard-sanitized-write'];

const originOf = (url: string): string => {
    try {
        const { protocol, host } = new URL(url);
        return `${protocol}//${host}`;
    } catch {
        return '';
    }
};

/**
 * Whether a page is granted a permission; nothing else is granted, and reading the clipboard never. In development the
 * UI is a `next dev` server (DOZU_UI_URL): it gets the same, so that recording can be tried there.
 */
export function isPermissionAllowed(permission: string, pageUrl: string, devUiUrl?: string): boolean {
    if (!UI_PERMISSIONS.includes(permission)) return false;
    const origin = originOf(pageUrl);
    return origin === APP_ORIGIN || (!!devUiUrl && origin !== '' && origin === originOf(devUiUrl));
}
