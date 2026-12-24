import { routing } from '@/i18n/routing';

const localePrefix = new RegExp(`^/(?:${routing.locales.join('|')})(?=/|$)`);

/** Whether the page at `pathname` is `url` or one nested under it. Links carry no locale prefix; pathnames do. */
export function isActiveRoute(pathname: string | null, url: string): boolean {
    if (!pathname) return false;
    const path = pathname.replace(localePrefix, '');
    return path === url || path.startsWith(`${url}/`);
}
