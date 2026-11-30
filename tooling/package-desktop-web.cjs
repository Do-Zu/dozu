'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { root, web, output, isInside, assertOutput, walkLinks } = require('./standalone-paths.cjs');

const destinationArgument = process.argv[2];
if (!destinationArgument || process.argv.length !== 3) {
    throw new Error('Usage: node tooling/package-desktop-web.cjs <new workspace staging directory>');
}
const destination = path.resolve(destinationArgument);
const parent = path.dirname(destination);
if (destination === root || !isInside(root, destination) || isInside(web, destination)
    || path.relative(parent, fs.realpathSync.native(parent)) !== '') {
    throw new Error('Choose a fresh staging directory under a canonical workspace parent.');
}

assertOutput();
const serverFiles = JSON.parse(fs.readFileSync(path.join(web, '.next/required-server-files.json'), 'utf8'));
if (!serverFiles.config.skipMiddlewareUrlNormalize || !serverFiles.config.images.unoptimized
    || !fs.statSync(path.join(output, 'apps/web/server.js'), { throwIfNoEntry: false })?.isFile()) {
    throw new Error('Build apps/web with NEXT_PUBLIC_DOZU_BUILD_PROFILE=desktop first.');
}

const applicationModules = path.join(output, 'apps/web/node_modules');
const rootModules = path.join(output, 'node_modules');
const store = path.join(rootModules, '.pnpm');
const packages = new Map();

function collectPackages(directory, scope = '', excludedName) {
    if (path.relative(directory, fs.realpathSync.native(directory)) !== '') {
        throw new Error(`Unexpected redirected dependency directory: ${directory}`);
    }
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        if (entry.isSymbolicLink() || entry.name === excludedName) continue;
        if (!entry.isDirectory()) throw new Error(`Unexpected file in the dependency directory: ${entry.name}`);
        const packageDirectory = path.join(directory, entry.name);
        if (!scope && entry.name.startsWith('@')) {
            collectPackages(packageDirectory, `${entry.name}/`);
            continue;
        }

        const name = scope + entry.name;
        const metadata = JSON.parse(fs.readFileSync(path.join(packageDirectory, 'package.json'), 'utf8'));
        if (metadata.name !== name || packages.has(name)) {
            throw new Error(`The desktop trace has conflicting package locations for ${name}.`);
        }
        packages.set(name, packageDirectory);
    }
}

collectPackages(rootModules, '', '.pnpm');
collectPackages(applicationModules);
if (path.relative(store, fs.realpathSync.native(store)) !== '') {
    throw new Error('Unexpected redirected pnpm trace directory.');
}
for (const entry of fs.readdirSync(store, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name !== 'node_modules') {
        collectPackages(path.join(store, entry.name, 'node_modules'));
    }
}

walkLinks(output, file => {
    const parts = path.relative(output, file).split(path.sep);
    const name = parts.slice(parts.lastIndexOf('node_modules') + 1).join('/');
    if ((!isInside(rootModules, file) && !isInside(applicationModules, file))
        || !packages.has(name) || path.relative(packages.get(name), fs.realpathSync.native(file)) !== '') {
        throw new Error(`Unexpected dependency link in the desktop trace: ${parts.join('/')}`);
    }
});

function copyOrdinaryTree(source, target, excluded = []) {
    fs.cpSync(source, target, {
        recursive: true,
        filter(file) {
            if (excluded.includes(file)) return false;
            const entry = fs.lstatSync(file);
            if ((!entry.isDirectory() && !entry.isFile()) || /^\.env(?:\.|$)/i.test(path.basename(file))) {
                throw new Error(`Unsafe file in desktop web input: ${file}`);
            }
            return true;
        },
    });
}

fs.mkdirSync(destination);
copyOrdinaryTree(output, destination, [rootModules, applicationModules]);
for (const [name, source] of packages) {
    copyOrdinaryTree(source, path.join(destination, 'node_modules', name));
}
for (const asset of ['public', '.next/static']) {
    copyOrdinaryTree(path.join(web, asset), path.join(destination, 'apps/web', asset));
}
console.log(`Staged the desktop web server, assets, and ${packages.size} traced packages in ${destination}.`);
