import { launchTokenHeadersFor } from '@/lib/desktop-target';

/**
 * GETs a stored file from the signed URL the API gave. `cache: 'no-store'`, not a Cache-Control header:
 * a cross-origin request with that header is refused by the Local Service's CORS preflight.
 */
export const fetchStoredFile = (url: string, headers: Record<string, string> = {}): Promise<Response> =>
    fetch(url, { method: 'GET', cache: 'no-store', headers: { ...headers, ...launchTokenHeadersFor(url) } });
