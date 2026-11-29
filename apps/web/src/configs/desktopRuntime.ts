export const isDesktopBuild = process.env.NEXT_PUBLIC_DOZU_BUILD_PROFILE === 'desktop';

export function parseLoopbackOrigin(value: unknown): URL | undefined {
    if (typeof value !== 'string') return;

    const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(value);
    if (!match || Number(match[1]) > 65535) return;

    const url = new URL(value);
    if (url.origin === value) return url;
}

async function discoverDesktopApiOrigin(): Promise<string> {
    const ui = parseLoopbackOrigin(window.location.origin);
    if (!ui) throw new Error('Invalid desktop UI origin');

    const response = await fetch('/api/desktop/runtime-config', { cache: 'no-store', redirect: 'error' });
    if (!response.ok) throw new Error('Desktop runtime configuration unavailable');

    const config: unknown = await response.json();
    if (typeof config !== 'object' || config === null || !('uiOrigin' in config) || !('apiOrigin' in config)) {
        throw new Error('Invalid desktop runtime configuration');
    }

    const api = parseLoopbackOrigin(config.apiOrigin);
    if (config.uiOrigin !== ui.origin || !api || api.origin === ui.origin) {
        throw new Error('Invalid desktop API origin');
    }

    return api.origin;
}

let discovery: Promise<string> | undefined;

export function getDesktopApiOrigin(): Promise<string> {
    if (!isDesktopBuild || typeof window === 'undefined') {
        return Promise.reject(new Error('Desktop API discovery requires the desktop browser build'));
    }

    discovery ??= discoverDesktopApiOrigin().catch((error: unknown) => {
        discovery = undefined;
        throw error;
    });
    return discovery;
}

export async function getDesktopApiUrl(path: string): Promise<string> {
    const origin = await getDesktopApiOrigin();
    if (!path.startsWith('/')) throw new Error('Desktop API path must start with a slash');

    const target = new URL(`/api${path}`, origin);
    if (!target.pathname.startsWith('/api/')) {
        throw new Error('Request target is outside the desktop API');
    }
    return target.href;
}
