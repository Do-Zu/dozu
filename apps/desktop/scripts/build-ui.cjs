// Builds apps/web as the Desktop App's UI: a Next static export (docs/adr/0009).
// apps/web is NOT edited. It is copied to .stage/, the structural changes a static export needs
// are applied to the copy, `next build` runs there with DOZU_TARGET=desktop (which selects the
// export config in apps/web/next.config.js), and the result lands in apps/desktop/ui/.
//   node scripts/build-ui.cjs
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const here = path.resolve(__dirname, '..');
const webSrc = path.resolve(here, '..', 'web');
const stage = path.join(here, '.stage');
const outDir = path.join(here, 'ui');
const stats = { patches: {} };
const count = (k, n = 1) => (stats.patches[k] = (stats.patches[k] || 0) + n);

// Pages that do not ship in the Desktop App (planning/desktop/feature-inventory.md section 2).
const DROP = ['auth', 'admin', 'class-based', 'teacher', 'request-teacher', 'activities', 'payment', 'welcome', 'about', 'blogs', 'tests'];

const walk = (dir, cb) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p, cb);
        else cb(p);
    }
};
const write = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
const read = (p) => fs.readFileSync(p, 'utf8');
const mustReplace = (file, from, to) => {
    const s = read(file);
    const t = s.replace(from, to);
    if (s === t) throw new Error(`patch did not apply to ${path.relative(stage, file)}: ${from}`);
    write(file, t);
};

if (!fs.existsSync(path.join(webSrc, 'node_modules', 'next'))) {
    console.error('apps/web/node_modules is missing. Run: pnpm install --filter dozu-ui-service --ignore-scripts');
    process.exit(2);
}
console.log(`[build-ui] staging ${stage}`);
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });
for (const name of fs.readdirSync(webSrc)) {
    // .env* is left out so no developer secret can be baked into NEXT_PUBLIC_* values
    if (['node_modules', '.next', 'out', 'docs'].includes(name) || name.startsWith('.env')) continue;
    fs.cpSync(path.join(webSrc, name), path.join(stage, name), { recursive: true });
}
fs.symlinkSync(path.join(webSrc, 'node_modules'), path.join(stage, 'node_modules'), 'junction');

const src = path.join(stage, 'src');
const loc = path.join(src, 'app', '[locale]');

// 1. middleware.ts does not run in an export; the app:// protocol handler replaces it
fs.rmSync(path.join(src, 'middleware.ts')); count('middleware');

// 2. 'use server' in i18n/messages.ts is not allowed in an export
{
    const f = path.join(src, 'i18n', 'messages.ts');
    write(f, read(f).replace(/^'use server';\s*/m, '')); count('serverOnly');
}

// 3. drop pages that do not ship; shared code stays importable
for (const d of DROP) {
    const dir = path.join(loc, d);
    if (!fs.existsSync(dir)) continue;
    walk(dir, (p) => {
        if (/[\\/](page|layout|loading|error|not-found|template)\.(tsx|ts|jsx|js)$/.test(p)) {
            fs.rmSync(p);
            if (/page\./.test(p)) count('pagesDropped');
        }
    });
}
// a barrel that re-exports a dropped page would not type-check
{
    const f = path.join(loc, 'payment', 'index.ts');
    if (fs.existsSync(f)) { write(f, read(f).split('\n').filter((l) => !/from ['"]\.\/page['"]/.test(l)).join('\n')); count('barrelFixed'); }
}

// 4. generateStaticParams with the placeholder "_" for every dynamic segment that still has a page
const dynDirs = [];
(function findDyn(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!e.isDirectory()) continue;
        const p = path.join(dir, e.name);
        if (/^\[[^\].]+\]$/.test(e.name)) dynDirs.push(p);
        findDyn(p);
    }
})(loc);
const hasPage = (dir) => { let f = false; walk(dir, (p) => { if (/[\\/]page\.(tsx|ts|jsx|js)$/.test(p)) f = true; }); return f; };
for (const d of dynDirs) {
    if (!hasPage(d)) continue;
    const key = path.basename(d).slice(1, -1);
    const existing = ['tsx', 'ts', 'jsx', 'js'].map((x) => path.join(d, `layout.${x}`)).find(fs.existsSync);
    let inner;
    if (existing) {
        // a layout already exists (often 'use client'): keep it, wrapped by a server layout
        fs.renameSync(existing, existing.replace(/layout\.(\w+)$/, '_inner-layout.$1'));
        inner = `import Inner from './_inner-layout';\nexport default function L({ children }: { children: React.ReactNode }) { return <Inner>{children}</Inner>; }\n`;
    } else {
        inner = `export default function L({ children }: { children: React.ReactNode }) { return <>{children}</>; }\n`;
    }
    write(path.join(d, 'layout.tsx'), `export const dynamicParams = false;\nexport function generateStaticParams() { return [{ ${key}: '_' }]; }\n${inner}`);
    count('generateStaticParams');
}
{
    const f = path.join(loc, 'layout.tsx');
    write(f, read(f) + `\nexport const dynamicParams = false;\nexport function generateStaticParams() { return [{ locale: 'en' }, { locale: 'vi' }]; }\n`);
    count('generateStaticParams');
}

// 5. useParams -> shim that reads the real value from the URL
write(path.join(src, 'lib', 'desktop-route-params.tsx'), read(path.join(here, 'scripts', 'overlay', 'desktop-route-params.tsx')));
walk(src, (p) => {
    if (!/\.(tsx|ts)$/.test(p) || p.endsWith('desktop-route-params.tsx')) return;
    const s = read(p);
    const m = s.match(/import\s*\{([^}]*)\}\s*from\s*['"]next\/navigation['"];?/);
    if (!m || !/\buseParams\b/.test(m[1])) return;
    const rest = m[1].split(',').map((x) => x.trim()).filter((x) => x && x !== 'useParams');
    const repl = (rest.length ? `import { ${rest.join(', ')} } from 'next/navigation';\n` : '') + `import { useParams } from '@/lib/desktop-route-params';`;
    write(p, s.replace(m[0], repl));
    count('useParamsFiles');
});

// 6. the API address is a runtime value: the port is chosen at launch and handed over by the
//    preload as window.dozu.apiBase, so NEXT_PUBLIC_API_URL / ..._SSE_URL are not baked in
walk(src, (p) => {
    if (!/\.(tsx|ts)$/.test(p)) return;
    const s = read(p);
    const t = s.replace(/process\.env\.NEXT_PUBLIC_(?:API_URL|API_STREAM_SSE_URL)\b/g, '(globalThis as { dozu?: { apiBase?: string } }).dozu?.apiBase');
    if (s !== t) { write(p, t); count('runtimeApiBase'); }
});

// 7. the language switcher also stores the Learner's choice (the protocol handler redirects with it)
mustReplace(path.join(src, 'hooks', 'useLanguageSwitcher.ts'), "const href = buildHref(basePath, query, hash);",
    "const href = buildHref(basePath, query, hash);\n        (window as unknown as { dozu?: { setLocale?: (l: string) => void } }).dozu?.setLocale?.(locale);");
count('storeLocale');

// 8. react-media-recorder spawns a Worker at import time, which breaks prerender
mustReplace(path.join(loc, 'home', 'components', 'actions', 'MediaModal.tsx'),
    "import RecordTab from './components/record/RecordTab';",
    "import dynamic from 'next/dynamic';\nconst RecordTab = dynamic(() => import('./components/record/RecordTab'), { ssr: false });");
count('browserOnlyModule');

// 9. build
const t0 = Date.now();
const r = spawnSync(process.execPath, [path.join(webSrc, 'node_modules', 'next', 'dist', 'bin', 'next'), 'build'], {
    cwd: stage, encoding: 'utf8', maxBuffer: 1 << 28,
    env: { ...process.env, DOZU_TARGET: 'desktop', NEXT_TELEMETRY_DISABLED: '1' },
});
stats.buildSeconds = Math.round((Date.now() - t0) / 100) / 10;
stats.exitCode = r.status;
console.log((r.stdout || '').split('\n').slice(-40).join('\n'));
if (r.status !== 0) { console.error((r.stderr || '').slice(-6000)); console.error(JSON.stringify(stats)); process.exit(r.status || 1); }

fs.rmSync(outDir, { recursive: true, force: true });
fs.cpSync(path.join(stage, 'out'), outDir, { recursive: true });
let files = 0, bytes = 0, html = 0;
walk(outDir, (p) => { files++; bytes += fs.statSync(p).size; if (p.endsWith('.html')) html++; });
stats.export = { files, htmlFiles: html, megabytes: Math.round((bytes / 1048576) * 10) / 10 };
console.log(JSON.stringify(stats, null, 2));
