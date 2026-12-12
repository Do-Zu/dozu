// Pure request resolution for the app://dozu protocol (ADR 0009). It replaces Next's
// middleware, which does not run in a static export: locale redirects, dynamic-route
// placeholder shells (segment "_"), RSC payloads, 404. No Electron imports, so it is unit-tested.
import path from 'node:path';

export const APP_ORIGIN = 'app://dozu';

export interface ExportFiles {
    /** Absolute root of the exported UI. */
    root: string;
    /** Every file under root, as a relative path with forward slashes. */
    files: readonly string[];
}

export type Resolution =
    | { kind: 'redirect'; location: string }
    | { kind: 'file'; file: string; contentType: string; via: 'asset' | 'page' | 'rsc' | 'page-shell' | 'rsc-shell' }
    | { kind: 'not-found'; file: string | null; contentType: string }
    | { kind: 'bad-request' };

export interface ResolverOptions {
    exportFiles: ExportFiles;
    locales: readonly string[];
    defaultLocale: string;
    /** The Learner's stored locale; read on every locale-less request. */
    getLocale: () => string;
    /** Called when a document request carries an explicit locale prefix. */
    onLocaleServed?: (locale: string) => void;
}

const MIME: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.txt': 'text/x-component',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.ttf': 'font/ttf',
    '.map': 'application/json',
    '.wasm': 'application/wasm',
};

export const contentTypeFor = (file: string): string =>
    MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';

interface Shell {
    re: RegExp;
    file: string;
    ext: '.html' | '.txt';
    wildcards: number;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every export file whose path has a "_" segment is the shell for that route tree. */
export function buildShells(files: readonly string[]): Shell[] {
    const shells: Shell[] = [];
    for (const file of files) {
        const ext = path.posix.extname(file);
        if (ext !== '.html' && ext !== '.txt') continue;
        const noExt = file.slice(0, -ext.length);
        const segs = noExt.split('/');
        if (!segs.includes('_')) continue;
        const re = new RegExp('^' + segs.map((s) => (s === '_' ? '[^/]+' : escapeRe(s))).join('/') + '$');
        shells.push({ re, file, ext, wildcards: segs.filter((s) => s === '_').length });
    }
    // fewest wildcards first = most specific wins
    return shells.sort((a, b) => a.wildcards - b.wildcards);
}

export function createAppResolver(opts: ResolverOptions) {
    const { exportFiles, locales, defaultLocale } = opts;
    const fileSet = new Set(exportFiles.files);
    const shells = buildShells(exportFiles.files);
    const abs = (rel: string) => path.join(exportFiles.root, ...rel.split('/'));
    const has = (rel: string) => fileSet.has(rel);
    const shellFor = (base: string, ext: '.html' | '.txt') => shells.find((s) => s.ext === ext && s.re.test(base));

    const notFound = (): Resolution => {
        const has404 = has('404.html');
        return { kind: 'not-found', file: has404 ? abs('404.html') : null, contentType: MIME['.html'] };
    };

    return function resolve(url: URL, requestHeaders: { rsc?: boolean } = {}): Resolution {
        let pathname: string;
        try {
            pathname = decodeURIComponent(url.pathname);
        } catch {
            return { kind: 'bad-request' };
        }
        if (pathname.split('/').includes('..') || pathname.includes('\0') || pathname.includes('\\')) {
            return { kind: 'bad-request' };
        }
        const isRsc = requestHeaders.rsc === true || url.searchParams.has('_rsc');
        const segs = pathname.split('/').filter(Boolean);
        const hasExt = path.posix.extname(pathname) !== '';

        // Middleware emulation: '/' and locale-less paths go to '/<locale>/...'.
        if (segs.length === 0 || (!locales.includes(segs[0]) && !hasExt && segs[0] !== '_next')) {
            const stored = opts.getLocale();
            const locale = locales.includes(stored) ? stored : defaultLocale;
            const rest = pathname === '/' ? '' : pathname;
            return { kind: 'redirect', location: `${APP_ORIGIN}/${locale}${rest}${url.search}` };
        }
        if (locales.includes(segs[0]) && !isRsc && !hasExt) opts.onLocaleServed?.(segs[0]);

        const rel = segs.join('/');
        const ext = path.posix.extname(rel);
        if (ext && ext !== '.html') {
            if (has(rel)) return { kind: 'file', file: abs(rel), contentType: contentTypeFor(rel), via: 'asset' };
            if (ext === '.txt') {
                const shell = shellFor(rel.slice(0, -4), '.txt');
                if (shell) return { kind: 'file', file: abs(shell.file), contentType: MIME['.txt'], via: 'rsc-shell' };
            }
            return notFound();
        }
        const base = rel.replace(/\.html$/, '');
        if (isRsc) {
            if (has(base + '.txt')) return { kind: 'file', file: abs(base + '.txt'), contentType: MIME['.txt'], via: 'rsc' };
            const shell = shellFor(base, '.txt');
            if (shell) return { kind: 'file', file: abs(shell.file), contentType: MIME['.txt'], via: 'rsc-shell' };
        }
        for (const candidate of [base + '.html', base + '/index.html']) {
            if (has(candidate)) return { kind: 'file', file: abs(candidate), contentType: MIME['.html'], via: 'page' };
        }
        const shell = shellFor(base, '.html');
        if (shell) return { kind: 'file', file: abs(shell.file), contentType: MIME['.html'], via: 'page-shell' };
        return notFound();
    };
}

/** CSP for every app:// response. The API origin is the one runtime value in it. */
export function contentSecurityPolicy(apiBase: string): string {
    const api = new URL(apiBase);
    const ws = `${api.protocol === 'https:' ? 'wss' : 'ws'}://${api.host}`;
    return [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https:",
        "media-src 'self' blob: https:",
        "font-src 'self' data:",
        // blob: is how pdf.js reads a PDF the UI already loaded
        `connect-src 'self' blob: ${api.origin} ${ws} https:`,
        "worker-src 'self' blob:",
        "frame-src https:",
        "object-src 'none'",
        "base-uri 'self'",
    ].join('; ');
}

export type ByteRange = { start: number; end: number } | 'unsatisfiable' | null;

/** Parses a single-range `Range: bytes=a-b` header against a file size. null = no usable range, serve whole file. */
export function parseByteRange(header: string | null, size: number): ByteRange {
    const m = /^bytes=(\d*)-(\d*)$/.exec((header ?? '').trim());
    if (!m || (m[1] === '' && m[2] === '')) return null;
    let start: number;
    let end: number;
    if (m[1] === '') {
        const suffix = Number(m[2]); // last N bytes
        if (suffix === 0) return 'unsatisfiable';
        start = Math.max(0, size - suffix);
        end = size - 1;
    } else {
        start = Number(m[1]);
        end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
    }
    if (start >= size || start > end) return 'unsatisfiable';
    return { start, end };
}
