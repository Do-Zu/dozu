const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function runStorageHelper(mode, directory) {
    const systemRoot = process.env.SystemRoot;
    if (!systemRoot || !path.isAbsolute(systemRoot)) throw new Error('Windows system directory is unavailable.');
    const powershell = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const command = fs.readFileSync(path.join(__dirname, 'windowsStorage.ps1'), 'utf8');
    return execFileSync(powershell, ['-NoProfile', '-NonInteractive', '-EncodedCommand',
        Buffer.from(command, 'utf16le').toString('base64')], {
        env: { SystemRoot: systemRoot, WINDIR: systemRoot, DOZU_STORAGE_MODE: mode,
            ...(directory ? { DOZU_STORAGE_DIRECTORY: directory } : {}) },
        encoding: 'utf8', windowsHide: true, timeout: 5000,
    }).trim();
}

function resolvePrivateDataRoot() {
    const root = Buffer.from(runStorageHelper('root'), 'base64').toString('utf8');
    if (!path.isAbsolute(root)) throw new Error('Could not resolve current-user Local AppData.');
    return root;
}

function ensurePrivateDirectory(directory) {
    if (!path.isAbsolute(directory)) throw new Error('Expected an absolute desktop directory.');
    runStorageHelper('directory', directory);
    return directory;
}

module.exports = { resolvePrivateDataRoot, ensurePrivateDirectory };
