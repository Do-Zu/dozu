// PROTOTYPE, throwaway. Builds apps/web as a Next static export WITHOUT editing apps/web.
// It copies apps/web into .stage/, applies the patches below (each counted per issue
// category), runs `next build` there, and moves the result to out/<scope>/.
//   node build.cjs desktop   -> drops pages that do not ship (feature-inventory.md)
//   node build.cjs all       -> exports every page, to measure what breaks
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const scope = ['all', 'naive'].includes(process.argv[2]) ? process.argv[2] : 'desktop';
const naive = scope === 'naive';
const here = __dirname;
const webSrc = path.resolve(here, '../../../../apps/web');
const stage = path.join(here, '.stage', scope);
const outDir = path.join(here, 'out', scope);
const stats = {
    scope,
    patches: {
        middleware: 0,
        serverOnly: 0,
        useParamsFiles: 0,
        useParamsCalls: 0,
        generateStaticParams: 0,
        nextImageConfig: 0,
        configOverride: 0,
        pagesDropped: 0,
        addedFiles: 0,
    },
};

// Pages that do not ship in the desktop app (feature-inventory.md section 2).
const DROP = [
    'auth', 'admin', 'class-based', 'teacher', 'request-teacher', 'activities',
    'payment', 'welcome', 'about', 'blogs', 'tests',
];

function walk(dir, cb) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p, cb);
        else cb(p);
    }
}
function write(p, s) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); }

console.log(`[build] scope=${scope} staging ${stage}`);
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });
for (const name of fs.readdirSync(webSrc)) {
    if (['node_modules', '.next', 'out', 'docs'].includes(name)) continue;
    fs.cpSync(path.join(webSrc, name), path.join(stage, name), { recursive: true });
}
// node_modules is shared through a junction so nothing is installed twice.
fs.symlinkSync(path.join(webSrc, 'node_modules'), path.join(stage, 'node_modules'), 'junction');

const app = path.join(stage, 'src', 'app');
const loc = path.join(app, '[locale]');

// naive = only flip output:'export' + images.unoptimized, change nothing else (measures what breaks)
fs.writeFileSync(
    path.join(stage, 'next.config.js'),
    "module.exports = { output: 'export', eslint: { ignoreDuringBuilds: true }, typescript: { ignoreBuildErrors: true }, images: { unoptimized: true } };\n",
);
if (!naive) {
// 1. middleware: not supported by output:'export'
fs.rmSync(path.join(stage, 'src', 'middleware.ts'));
stats.patches.middleware++;

// 2. server-only API: 'use server' in i18n/messages.ts
{
    const f = path.join(stage, 'src', 'i18n', 'messages.ts');
    write(f, fs.readFileSync(f, 'utf8').replace(/^'use server';\s*/m, ''));
    stats.patches.serverOnly++;
}

// 3. next.config: static export + unoptimized images + no rewrites/standalone
write(
    path.join(stage, 'next.config.js'),
    `module.exports = {
  output: 'export',
  trailingSlash: false,
  reactStrictMode: false,
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: true }, // dropped pages leave dangling barrel imports; counted separately via tsc
  images: { unoptimized: true },
};\n`,
);
stats.patches.configOverride++;
stats.patches.nextImageConfig++;

// 4. drop pages that do not ship (only the route files; shared components stay importable)
if (scope === 'desktop') {
    for (const d of DROP) {
        const dir = path.join(loc, d);
        if (!fs.existsSync(dir)) continue;
        walk(dir, (p) => {
            if (/[\\/](page|layout|loading|error|not-found|template)\.(tsx|ts|jsx|js)$/.test(p)) {
                fs.rmSync(p);
                if (/page\./.test(p)) stats.patches.pagesDropped++;
            }
        });
    }
    // payment/auth layouts removed too; keep parents' layouts
}

// 5. generateStaticParams placeholder for every dynamic segment that still has a page
const dynDirs = [];
function findDyn(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!e.isDirectory()) continue;
        const p = path.join(dir, e.name);
        if (/^\[[^\].]+\]$/.test(e.name) && e.name !== '[locale]') dynDirs.push(p);
        findDyn(p);
    }
}
findDyn(loc);
function hasPage(dir) {
    let found = false;
    walk(dir, (p) => { if (/[\\/]page\.(tsx|ts|jsx|js)$/.test(p)) found = true; });
    return found;
}
for (const d of dynDirs) {
    if (!hasPage(d)) continue;
    const key = path.basename(d).slice(1, -1);
    const existing = ['tsx', 'ts', 'jsx', 'js'].map((x) => path.join(d, `layout.${x}`)).find(fs.existsSync);
    let inner = '';
    if (existing) {
        // a layout already exists (often 'use client'): wrap it in a server layout
        const innerPath = existing.replace(/layout\.(\w+)$/, '_inner-layout.$1');
        fs.renameSync(existing, innerPath);
        inner = `import Inner from './_inner-layout';\nexport default function L({ children }: { children: React.ReactNode }) { return <Inner>{children}</Inner>; }\n`;
    } else {
        inner = `export default function L({ children }: { children: React.ReactNode }) { return <>{children}</>; }\n`;
    }
    write(
        path.join(d, 'layout.tsx'),
        `export const dynamicParams = false;\nexport function generateStaticParams() { return [{ ${key}: '_' }]; }\n${inner}`,
    );
    stats.patches.generateStaticParams++;
}
// [locale]
{
    const f = path.join(loc, 'layout.tsx');
    write(
        f,
        fs.readFileSync(f, 'utf8') +
            `\nexport const dynamicParams = false;\nexport function generateStaticParams() { return [{ locale: 'en' }, { locale: 'vi' }]; }\n`,
    );
    stats.patches.generateStaticParams++;
}

// 6. useParams -> shim that reads the real value from location.pathname
const shim = fs.readFileSync(path.join(here, 'overlay', 'desktop-route-params.tsx'), 'utf8');
write(path.join(stage, 'src', 'lib', 'desktop-route-params.tsx'), shim);
stats.patches.addedFiles++;
walk(path.join(stage, 'src'), (p) => {
    if (!/\.(tsx|ts)$/.test(p) || p.endsWith('desktop-route-params.tsx')) return;
    let s = fs.readFileSync(p, 'utf8');
    const m = s.match(/import\s*\{([^}]*)\}\s*from\s*['"]next\/navigation['"];?/);
    if (!m || !/\buseParams\b/.test(m[1])) return;
    const rest = m[1].split(',').map((x) => x.trim()).filter((x) => x && x !== 'useParams');
    const calls = (s.match(/\buseParams\s*[<(]/g) || []).length;
    const repl =
        (rest.length ? `import { ${rest.join(', ')} } from 'next/navigation';\n` : '') +
        `import { useParams } from '@/lib/desktop-route-params';`;
    s = s.replace(m[0], repl);
    fs.writeFileSync(p, s);
    stats.patches.useParamsFiles++;
    stats.patches.useParamsCalls += calls;
});

// 7. probe page + public image used by the check harness
write(path.join(loc, 'proto', 'page.tsx'), fs.readFileSync(path.join(here, 'overlay', 'proto', 'page.tsx'), 'utf8'));
fs.copyFileSync(path.join(here, 'overlay', 'proto-logo.png'), path.join(stage, 'public', 'proto-logo.png'));
stats.patches.addedFiles += 2;

// 7b. browser-only module (react-media-recorder spawns a Worker at import time) -> client-only lazy import
{
    const f = path.join(loc, 'home', 'components', 'actions', 'MediaModal.tsx');
    let t = fs.readFileSync(f, 'utf8');
    t = t.replace(
        "import RecordTab from './components/record/RecordTab';",
        "import dynamic from 'next/dynamic';\nconst RecordTab = dynamic(() => import('./components/record/RecordTab'), { ssr: false });",
    );
    fs.writeFileSync(f, t);
    stats.patches.browserOnlyModule = 1;
}

}
// 8. build
const t0 = Date.now();
const r = spawnSync(process.execPath, [path.join(webSrc, 'node_modules', 'next', 'dist', 'bin', 'next'), 'build'], {
    cwd: stage,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000' },
});
stats.buildSeconds = Math.round((Date.now() - t0) / 100) / 10;
stats.exitCode = r.status;
fs.mkdirSync(path.join(here, 'logs'), { recursive: true });
fs.writeFileSync(path.join(here, 'logs', `build-${scope}.log`), (r.stdout || '') + '\n--- stderr ---\n' + (r.stderr || ''));
console.log((r.stdout || '').split('\n').slice(-60).join('\n'));
if (r.status !== 0) console.log((r.stderr || '').slice(-6000));

if (r.status === 0) {
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(outDir), { recursive: true });
    fs.cpSync(path.join(stage, 'out'), outDir, { recursive: true });
    let files = 0, bytes = 0, html = 0;
    walk(outDir, (p) => { files++; bytes += fs.statSync(p).size; if (p.endsWith('.html')) html++; });
    stats.export = { files, htmlFiles: html, megabytes: Math.round(bytes / 1048576 * 10) / 10 };
}
fs.writeFileSync(path.join(here, 'logs', `stats-${scope}.json`), JSON.stringify(stats, null, 2));
console.log(JSON.stringify(stats, null, 2));
