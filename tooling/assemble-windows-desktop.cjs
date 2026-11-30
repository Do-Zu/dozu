'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { root, isInside } = require('./standalone-paths.cjs');

const MANIFEST = 'resources/distribution-manifest.json';
const COMPONENTS = {
    electron: ['electron.exe', 'electron_wer.dll', 'LICENSE', 'LICENSES.chromium.html', 'version'],
    node: ['node.exe', 'LICENSE'],
    postgresql: ['bin/postgres.exe', 'bin/initdb.exe', 'bin/pg_ctl.exe', 'bin/pg_isready.exe', 'share/postgres.bki'],
    embedding: ['python/python.exe', 'service/run.py', 'service/packaging/model-manifest.json',
        'service/resources/model/model.safetensors'],
    api: ['dist/index.js', 'desktop-schema/000-base.sql', 'pnpm-lock.yaml', 'LICENSE'],
    web: ['apps/web/server.js', 'apps/web/.next/BUILD_ID', 'apps/web/public/pdf.worker.min.mjs'],
};

function canonicalDirectory(directory) {
    if (path.relative(directory, fs.realpathSync.native(directory)) !== '' || !fs.statSync(directory).isDirectory()) {
        throw new Error(`Expected a canonical directory: ${directory}`);
    }
    return directory;
}

function verifiedFile(filename) {
    if (!fs.lstatSync(filename).isFile() || path.relative(filename, fs.realpathSync.native(filename)) !== '') {
        throw new Error(`Expected an ordinary file: ${filename}`);
    }
    return filename;
}

async function inventory(directory) {
    const files = [];
    const pending = [];
    async function hashFile(relative) {
        const filename = path.join(directory, relative);
        const { size: bytes } = await fs.promises.stat(filename);
        const sha256 = createHash('sha256');
        if (bytes <= 1024 * 1024) {
            sha256.update(await fs.promises.readFile(filename));
        } else {
            for await (const chunk of fs.createReadStream(filename)) sha256.update(chunk);
        }
        return { path: relative, bytes, sha256: sha256.digest('hex') };
    }

    async function flush() {
        files.push(...await Promise.all(pending.splice(0).map(hashFile)));
    }

    async function visit(relative) {
        for (const entry of fs.readdirSync(path.join(directory, relative), { withFileTypes: true })
            .sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
            const entryPath = path.posix.join(relative, entry.name);
            if (entry.isDirectory()) {
                await visit(entryPath);
                continue;
            }
            if (!entry.isFile()) throw new Error(`Unexpected entry in distribution: ${entryPath}`);
            if (entryPath === MANIFEST) continue;
            pending.push(entryPath);
            if (pending.length === 16) await flush();
        }
    }
    await visit('');
    await flush();
    return { format: 1, platform: 'win32-x64', files };
}

function copyTree(source, destination, excluded = new Set()) {
    fs.cpSync(source, destination, {
        recursive: true,
        filter(filename) {
            if (excluded.has(path.relative(source, filename))) return false;
            const entry = fs.lstatSync(filename);
            if ((!entry.isFile() && !entry.isDirectory()) || /^\.env(?:\.|$)/i.test(path.basename(filename))) {
                throw new Error(`Unexpected input in distribution: ${filename}`);
            }
            return true;
        },
    });
}

async function assemble(inputs, directory) {
    if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Use a Windows x64 build host.');
    if (!isInside(root, directory) || directory === root) throw new Error('Stage in a fresh workspace directory.');
    canonicalDirectory(path.dirname(directory));

    const sourceDirectories = new Map();
    for (const [component, required] of Object.entries(COMPONENTS)) {
        const source = canonicalDirectory(path.resolve(inputs[component]));
        if (isInside(source, directory) || isInside(directory, source)) throw new Error('Inputs must be outside the output tree.');
        for (const file of required) verifiedFile(path.join(source, file));
        sourceDirectories.set(component, source);
    }
    const electron = sourceDirectories.get('electron');
    for (const reserved of ['resources/app', 'resources/app.asar', 'resources/runtime', MANIFEST, 'Dozu.exe']) {
        if (fs.lstatSync(path.join(electron, reserved), { throwIfNoEntry: false })) {
            throw new Error('Use the unmodified Electron distribution as input.');
        }
    }
    const postgresLicense = verifiedFile(path.resolve(inputs.postgresqlLicense));
    const embeddingLicenses = canonicalDirectory(path.resolve(inputs.embeddingLicenses));
    verifiedFile(path.join(embeddingLicenses, 'provenance.json'));

    fs.mkdirSync(directory);
    copyTree(electron, directory, new Set([path.join('resources', 'default_app.asar')]));
    fs.renameSync(path.join(directory, 'electron.exe'), path.join(directory, 'Dozu.exe'));
    fs.renameSync(path.join(directory, 'electron_wer.dll'), path.join(directory, 'Dozu_wer.dll'));

    const app = path.join(directory, 'resources/app');
    fs.mkdirSync(app);
    for (const file of ['package.json', 'main.cjs', 'installedRuntime.cjs', 'localHttp.cjs', 'postgresBootstrap.cjs', 'supervisor.cjs',
        'windowsStorage.cjs', 'windowsStorage.ps1']) {
        fs.copyFileSync(verifiedFile(path.join(root, 'apps/desktop', file)), path.join(app, file));
    }
    const runtime = path.join(directory, 'resources/runtime');
    for (const [name, source] of sourceDirectories) {
        if (name !== 'electron' && name !== 'node') copyTree(source, path.join(runtime, name));
    }
    const node = path.join(runtime, 'node');
    fs.mkdirSync(node);
    for (const file of COMPONENTS.node) {
        fs.copyFileSync(path.join(sourceDirectories.get('node'), file), path.join(node, file));
    }
    fs.copyFileSync(postgresLicense, path.join(runtime, 'postgresql/COPYRIGHT'));
    copyTree(embeddingLicenses, path.join(runtime, 'embedding/licenses'));

    const manifest = await inventory(directory);
    fs.writeFileSync(path.join(directory, MANIFEST), JSON.stringify(manifest) + '\n', { flag: 'wx' });
    report(manifest);
}

function report(manifest) {
    const bytes = manifest.files.reduce((total, file) => total + file.bytes, 0);
    console.log(`${manifest.files.length} payload files, ${bytes} bytes.`);
}

async function main() {
    const [input, output] = process.argv.slice(2);
    if (!input || !output || process.argv.length !== 4) {
        throw new Error('Use <inputs.json> <new stage directory> or --verify <stage directory>.');
    }
    const directory = path.resolve(output);
    if (input === '--verify') {
        canonicalDirectory(directory);
        const expected = JSON.parse(fs.readFileSync(verifiedFile(path.join(directory, MANIFEST)), 'utf8'));
        const measured = await inventory(directory);
        if (JSON.stringify(expected) !== JSON.stringify(measured)) throw new Error('Distribution inventory mismatch.');
        report(measured);
    } else {
        await assemble(JSON.parse(fs.readFileSync(input, 'utf8')), directory);
    }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
