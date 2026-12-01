const { execFile } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const { ensurePrivateDirectory } = require('./windowsStorage.cjs');

const runFile = promisify(execFile);
const USER = 'dozu_local';
const PASSWORD = /^[A-Za-z0-9_-]{43}$/;

function plainFileExists(filename) {
    const stat = fs.lstatSync(filename, { throwIfNoEntry: false });
    if (!stat) return false;
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1
        || path.relative(filename, fs.realpathSync.native(filename)) !== '') {
        throw new Error('Invalid PostgreSQL bootstrap file.');
    }
    return true;
}

async function readOrCreateSecret(credential, safeStorage, mustExist) {
    if (!await safeStorage.isAsyncEncryptionAvailable()) {
        throw new Error('Windows credential encryption is unavailable.');
    }
    let value;
    if (plainFileExists(credential)) {
        ({ result: value } = await safeStorage.decryptStringAsync(fs.readFileSync(credential)));
    } else {
        if (mustExist) throw new Error('The desktop database credential is missing.');
        value = randomBytes(32).toString('base64url');
        const encrypted = await safeStorage.encryptStringAsync(value);
        fs.writeFileSync(credential, encrypted, { flag: 'wx', flush: true });
    }
    if (value?.length !== 43 || !PASSWORD.test(value)) throw new Error('A desktop credential could not be read.');
    return value;
}

function prepareProviderStorageKey(dataRoot, safeStorage) {
    const secrets = ensurePrivateDirectory(path.join(dataRoot, 'secrets'));
    return readOrCreateSecret(path.join(secrets, 'provider-storage.bin'), safeStorage, false);
}

async function preparePostgres({ dataRoot, initdb, env, safeStorage }) {
    const dbRoot = ensurePrivateDirectory(path.join(dataRoot, 'database'));
    const bootstrap = ensurePrivateDirectory(path.join(dbRoot, 'bootstrap'));
    const passwordFile = path.join(bootstrap, 'initdb.pw');

    const credential = path.join(dbRoot, 'postgres-credential.bin');
    const cluster = path.join(dbRoot, 'cluster');
    const pending = path.join(dbRoot, 'cluster.pending');
    if (fs.lstatSync(pending, { throwIfNoEntry: false })) {
        throw new Error('A previous PostgreSQL initialization requires recovery.');
    }
    if (plainFileExists(passwordFile)) fs.unlinkSync(passwordFile);

    const clusterExists = !!fs.lstatSync(cluster, { throwIfNoEntry: false });
    const password = await readOrCreateSecret(credential, safeStorage, clusterExists);

    if (clusterExists) {
        ensurePrivateDirectory(cluster);
    } else {
        ensurePrivateDirectory(pending);
        try {
            fs.writeFileSync(passwordFile, `${password}\n`, { flag: 'wx', flush: true });
            await runFile(initdb, [
                '-D', pending, `--username=${USER}`, '--auth-host=scram-sha-256',
                '--auth-local=scram-sha-256', '--encoding=UTF8', '--locale=C', `--pwfile=${passwordFile}`,
            ], { cwd: bootstrap, env, windowsHide: true, timeout: 60_000 });
        } finally {
            if (plainFileExists(passwordFile)) fs.unlinkSync(passwordFile);
        }
        fs.renameSync(pending, cluster);
    }

    const database = new URL('postgresql://127.0.0.1/postgres');
    database.username = USER;
    database.password = password;
    return database;
}

module.exports = { preparePostgres, prepareProviderStorageKey };
