const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const STARTUP_FILES = [
    'node/node.exe',
    'postgresql/bin/postgres.exe',
    'postgresql/bin/initdb.exe',
    'postgresql/bin/pg_ctl.exe',
    'postgresql/bin/pg_isready.exe',
    'embedding/python/python.exe',
    'embedding/service/run.py',
    'embedding/service/packaging/model-manifest.json',
    'api/dist/index.js',
    'api/desktop-schema/000-base.sql',
    'web/apps/web/server.js',
];

function canonicalEntry(filename, kind) {
    const entry = fs.lstatSync(filename);
    if (!entry[kind]() || path.relative(filename, fs.realpathSync.native(filename)) !== '') {
        throw new Error('An installed resource is missing or redirected.');
    }
    return entry;
}

async function verifyInstalledRuntime(resources, appPath) {
    if (!path.isAbsolute(resources) || path.relative(path.join(resources, 'app'), appPath) !== '') {
        throw new Error('The packaged application is outside its installed resources.');
    }
    canonicalEntry(resources, 'isDirectory');
    canonicalEntry(appPath, 'isDirectory');
    const runtime = path.join(resources, 'runtime');
    canonicalEntry(runtime, 'isDirectory');

    const manifestFile = path.join(resources, 'distribution-manifest.json');
    canonicalEntry(manifestFile, 'isFile');
    const manifest = JSON.parse(await fs.promises.readFile(manifestFile, 'utf8'));
    if (manifest.format !== 1 || manifest.platform !== 'win32-x64' || !Array.isArray(manifest.files)) {
        throw new Error('The installed resource inventory is invalid.');
    }

    const startupPaths = new Set(STARTUP_FILES.map(relative => `resources/runtime/${relative}`));
    const entries = new Map();
    for (const item of manifest.files) {
        if (!startupPaths.has(item?.path)) continue;
        if (entries.has(item.path) || !Number.isSafeInteger(item.bytes) || item.bytes <= 0
            || !/^[a-f0-9]{64}$/.test(item.sha256)) {
            throw new Error('An installed startup file has an invalid inventory entry.');
        }
        entries.set(item.path, item);
    }

    await Promise.all(STARTUP_FILES.map(async relative => {
        const expected = entries.get(`resources/runtime/${relative}`);
        const filename = path.join(runtime, relative);
        if (!expected || canonicalEntry(filename, 'isFile').size !== expected.bytes) {
            throw new Error('An installed startup file does not match the resource inventory.');
        }
        const digest = createHash('sha256');
        for await (const chunk of fs.createReadStream(filename)) digest.update(chunk);
        if (digest.digest('hex') !== expected.sha256) {
            throw new Error('An installed startup file does not match the resource inventory.');
        }
    }));
    return runtime;
}

module.exports = { verifyInstalledRuntime };
