import { describe, expect, it } from 'vitest';
import { createAppResolver, contentSecurityPolicy } from '../src/protocol/app-protocol';

const files = [
    '404.html',
    'en/home.html', 'en/home.txt',
    'en/topics/_.html', 'en/topics/_.txt',
    'en/topics/_/settings/anki.html', 'en/topics/_/settings/anki.txt',
    'en/topics/new.html',
    'vi/home.html',
    // No page has two ids today; this invented pair keeps that case covered.
    'en/books/_/pages/_.html', 'en/books/_.html',
    '_next/static/chunks/app.js', 'pdf.worker.min.mjs',
];

function make(locale = 'en') {
    const served: string[] = [];
    let stored = locale;
    const resolve = createAppResolver({
        exportFiles: { root: 'C:\\ui', files },
        locales: ['en', 'vi'],
        defaultLocale: 'en',
        getLocale: () => stored,
        onLocaleServed: (l) => served.push(l),
    });
    return { resolve, served, setStored: (l: string) => (stored = l) };
}
const u = (p: string) => new URL('app://dozu' + p);

describe('app protocol resolver', () => {
    it('redirects / to the stored locale, not just the last served one', () => {
        const { resolve, setStored } = make('vi');
        expect(resolve(u('/'))).toEqual({ kind: 'redirect', location: 'app://dozu/vi' });
        setStored('en');
        expect(resolve(u('/'))).toEqual({ kind: 'redirect', location: 'app://dozu/en' });
    });

    it('redirects locale-less paths and keeps the query string', () => {
        const { resolve } = make('vi');
        expect(resolve(u('/home?x=1'))).toEqual({ kind: 'redirect', location: 'app://dozu/vi/home?x=1' });
    });

    it('falls back to the default locale when the stored one is unknown', () => {
        const { resolve } = make('fr');
        expect(resolve(u('/home'))).toMatchObject({ location: 'app://dozu/en/home' });
    });

    it('serves an exact page', () => {
        const { resolve } = make();
        expect(resolve(u('/en/home'))).toMatchObject({ kind: 'file', via: 'page', contentType: 'text/html; charset=utf-8' });
    });

    it('serves the placeholder shell for any id, and the RSC payload shell', () => {
        const { resolve } = make();
        expect(resolve(u('/en/topics/42'))).toMatchObject({ via: 'page-shell', file: expect.stringContaining('_.html') });
        expect(resolve(u('/en/topics/42.txt'))).toMatchObject({ via: 'rsc-shell', contentType: 'text/x-component' });
        expect(resolve(u('/en/topics/42?_rsc=abc'))).toMatchObject({ via: 'rsc-shell' });
        expect(resolve(u('/en/topics/42'), { rsc: true })).toMatchObject({ via: 'rsc-shell' });
    });

    it('prefers an exact page over a shell', () => {
        const { resolve } = make();
        expect(resolve(u('/en/topics/new'))).toMatchObject({ via: 'page', file: expect.stringContaining('new.html') });
    });

    it('handles nested and multi-id shells', () => {
        const { resolve } = make();
        expect(resolve(u('/en/topics/42/settings/anki'))).toMatchObject({ via: 'page-shell', file: expect.stringContaining('anki.html') });
        expect(resolve(u('/en/books/7/pages/9'))).toMatchObject({ via: 'page-shell', file: expect.stringContaining('pages') });
    });

    it('serves static assets with the right type', () => {
        const { resolve } = make();
        expect(resolve(u('/_next/static/chunks/app.js'))).toMatchObject({ via: 'asset', contentType: 'text/javascript' });
        expect(resolve(u('/pdf.worker.min.mjs'))).toMatchObject({ via: 'asset', contentType: 'text/javascript' });
    });

    it('returns the exported 404 page for unknown paths and missing assets', () => {
        const { resolve } = make();
        expect(resolve(u('/en/nope/page'))).toMatchObject({ kind: 'not-found', file: expect.stringContaining('404.html') });
        expect(resolve(u('/_next/static/missing.js'))).toMatchObject({ kind: 'not-found' });
    });

    it('rejects traversal and malformed escapes', () => {
        const { resolve } = make();
        expect(resolve(u('/en/..%2F..%2Fsecret'))).toEqual({ kind: 'bad-request' });
        expect(resolve(u('/en/%2e%2e/%2e%2e/secret')).kind).not.toBe('file'); // the URL parser already collapses these
        expect(resolve(u('/en/%E0%A4%A'))).toEqual({ kind: 'bad-request' });
        expect(resolve(u('/en/a%5Cb'))).toEqual({ kind: 'bad-request' });
    });

    it('reports an explicit locale only for document requests', () => {
        const { resolve, served } = make();
        resolve(u('/vi/home'));
        resolve(u('/en/home?_rsc=x'));
        resolve(u('/vi/home.txt'));
        expect(served).toEqual(['vi']);
    });
});

describe('content security policy', () => {
    it('allows the runtime API origin and websocket, nothing is baked in', () => {
        const csp = contentSecurityPolicy('http://127.0.0.1:51234');
        expect(csp).toContain('connect-src');
        expect(csp).toContain('http://127.0.0.1:51234');
        expect(csp).toContain('ws://127.0.0.1:51234');
        expect(csp).toContain("object-src 'none'");
    });

    it('lets pdf.js read the blob: URL the UI made for a loaded PDF', () => {
        const connect = contentSecurityPolicy('http://127.0.0.1:51234').split('; ').find((d) => d.startsWith('connect-src'));
        expect(connect).toContain('blob:');
    });
});

import { parseByteRange } from '../src/protocol/app-protocol';

describe('byte ranges', () => {
    it('parses start-end, open-ended and suffix ranges', () => {
        expect(parseByteRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 });
        expect(parseByteRange('bytes=900-', 1000)).toEqual({ start: 900, end: 999 });
        expect(parseByteRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 });
        expect(parseByteRange('bytes=0-5000', 1000)).toEqual({ start: 0, end: 999 });
    });
    it('ignores what it cannot use and rejects what cannot be satisfied', () => {
        expect(parseByteRange(null, 10)).toBeNull();
        expect(parseByteRange('items=0-1', 10)).toBeNull();
        expect(parseByteRange('bytes=0-1,5-6', 10)).toBeNull();
        expect(parseByteRange('bytes=20-30', 10)).toBe('unsatisfiable');
        expect(parseByteRange('bytes=5-2', 10)).toBe('unsatisfiable');
    });
});
