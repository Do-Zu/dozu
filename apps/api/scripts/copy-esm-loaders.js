// tsc does not copy .cjs files; the ESM loaders (see src/services/pdf/unpdf.loader.cjs) must sit next
// to the compiled services that require them.
const fs = require('node:fs');
const path = require('node:path');

const src = path.resolve(__dirname, '../src');
const dist = path.resolve(__dirname, '../dist');

const walk = dir =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : full.endsWith('.loader.cjs') ? [full] : [];
    });

for (const file of walk(src)) {
    const target = path.join(dist, path.relative(src, file));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(file, target);
}
