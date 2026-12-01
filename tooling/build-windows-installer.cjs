'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { root, isInside } = require('./standalone-paths.cjs');

const VC_VERSION = '14.52.37029.0';
const VC_SHA256 = '9c02c9ed120f671b900e6b9471d890e3b2414117a7e53f4ae2e855466fa2b7c9';
const ARCHIVER_SHA256 = 'dd3757f31c97e33776f2590317d4fb12f2da075db3dbb1e3f94d0f2a01d84ffa';
const ARCHIVER_LICENSE_SHA256 = '39d2187b942cc88818dd959e53c6b7dddd152097a42061467c4d56050168d646';
const INVENTORY = 'resources/distribution-manifest.json';

function nsisPath(value) {
    if (/[$"\r\n]/.test(value)) throw new Error(`Unsupported character in NSIS path: ${value}`);
    return value.replaceAll('/', '\\');
}

function uninstallInstructions(files, directories) {
    const checks = directories.flatMap(directory => [
        `Push "$INSTDIR\\${nsisPath(directory)}"`,
        'Call un.AssertPlainDirectory',
    ]);
    // Verify every parent before deleting any payload file. Removal is nonrecursive.
    const removeFiles = files.map(file => `Delete "$INSTDIR\\${nsisPath(file)}"`);
    const removeDirectories = directories.toReversed().map(dir => `RMDir "$INSTDIR\\${nsisPath(dir)}"`);
    return [...checks, ...removeFiles, ...removeDirectories].join('\n') + '\n';
}

function checkHash(file, expected) {
    if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== expected) {
        throw new Error(`Input does not match its pinned SHA-256: ${path.basename(file)}`);
    }
}

function main() {
    const [compilerArg, archiverArg, payloadArg, vcArg, outputArg] = process.argv.slice(2);
    if (process.platform !== 'win32' || process.arch !== 'x64' || process.argv.length !== 7) {
        throw new Error('On Windows x64, use <makensis.exe> <x64/7za.exe> <payload directory> <vc_redist.x64.exe> <new output directory>.');
    }
    const [compiler, archiver, payload, vc, output] = [compilerArg, archiverArg, payloadArg, vcArg, outputArg]
        .map(value => path.resolve(value));
    const parent = path.dirname(output);
    if (output === root || !isInside(root, output) || isInside(payload, output)
        || path.relative(parent, fs.realpathSync.native(parent)) !== '') {
        throw new Error('Use a new workspace output directory outside the payload.');
    }
    if (execFileSync(compiler, ['/VERSION'], { encoding: 'utf8', windowsHide: true }).trim() !== 'v3.12') {
        throw new Error('Use the pinned NSIS 3.12 compiler.');
    }
    const archiverLicense = path.resolve(path.dirname(archiver), '../License.txt');
    checkHash(vc, VC_SHA256);
    checkHash(archiver, ARCHIVER_SHA256);
    checkHash(archiverLicense, ARCHIVER_LICENSE_SHA256);
    execFileSync(process.execPath, [path.join(__dirname, 'assemble-windows-desktop.cjs'), '--verify', payload], {
        stdio: 'inherit', windowsHide: true,
    });

    const { version } = JSON.parse(fs.readFileSync(path.join(payload, 'resources/app/package.json'), 'utf8'));
    if (!/^\d+\.\d+\.\d+$/.test(version) || version.split('.').some(value => Number(value) > 65535)) {
        throw new Error('Windows installer version must have three numeric components of at most 65535 each.');
    }
    const { files: inventory } = JSON.parse(fs.readFileSync(path.join(payload, INVENTORY), 'utf8'));
    const files = [INVENTORY, ...inventory.map(item => item.path)];
    const directories = new Set();
    for (const file of files) {
        for (let parent = path.posix.dirname(file); parent !== '.'; parent = path.posix.dirname(parent)) {
            directories.add(parent);
        }
    }
    const orderedDirectories = [...directories].sort((a, b) => a.length - b.length);
    const maxInstallRoot = Math.min(
        258 - Math.max(...files.map(file => file.length)),
        247 - Math.max(...orderedDirectories.map(dir => dir.length)),
    ) - '.new'.length;
    fs.mkdirSync(output);
    const removePayload = path.join(output, 'remove-payload.nsh');
    fs.writeFileSync(removePayload, '\ufeff' + uninstallInstructions(files, orderedDirectories));
    const archiveList = path.join(output, 'archive-files.txt');
    fs.writeFileSync(archiveList, files.map(nsisPath).join('\n') + '\n');
    const archive = path.join(output, 'payload.7z');
    execFileSync(archiver, ['a', '-t7z', '-mx=5', '-mmt=4', '-scsUTF-8', '-bb0', archive, `@${archiveList}`], {
        cwd: payload, stdio: 'inherit', windowsHide: true,
    });
    const setup = path.join(output, `Dozu-${version}-windows-x64-unsigned.exe`);
    const definitions = {
        SETUP_FILE: nsisPath(setup),
        PAYLOAD_ARCHIVE: nsisPath(archive),
        PAYLOAD_EXTRACTOR: nsisPath(archiver),
        EXTRACTOR_LICENSE: nsisPath(archiverLicense),
        STORAGE_HELPER: nsisPath(path.join(payload, 'resources/app/windowsStorage.ps1')),
        INSTALL_HELPER: nsisPath(path.join(__dirname, 'windows-install-payload.ps1')),
        MINIMUM_TEMP_BYTES: fs.statSync(archive).size + 64 * 1024 * 1024,
        REMOVE_PAYLOAD: nsisPath(removePayload),
        VC_INSTALLER: nsisPath(vc),
        VC_VERSION,
        PRODUCT_VERSION: version,
        MAX_INSTALL_ROOT: maxInstallRoot,
        MINIMUM_FREE_BYTES: 10_000_000_000,
    };
    console.log(`Building setup with an install-root limit of ${maxInstallRoot} characters.`);
    execFileSync(compiler, ['/V2', ...Object.entries(definitions).map(([key, value]) => `/D${key}=${value}`),
        path.join(__dirname, 'windows-desktop.nsi')], { stdio: 'inherit', windowsHide: true });
    console.log(`${setup} (${fs.statSync(setup).size} bytes)`);
}

try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
