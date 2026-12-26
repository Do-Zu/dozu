// Preloaded (node -r) in front of scripts/dev.cjs: records the programs it would run, one JSON line each in
// DOZU_STUB_LOG, instead of running them. DOZU_STUB_BUILD_STATUS is the exit status of the Local Service build.
const childProcess = require('child_process');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

const record = (entry) => fs.appendFileSync(process.env.DOZU_STUB_LOG, JSON.stringify(entry) + '\n');
const apiRoot = path.resolve(__dirname, '..', '..', '..', 'api');

childProcess.spawnSync = (command, args, options) => {
    // spawnSync(command, options) has no argument list
    const opts = Array.isArray(args) ? options : args;
    const isBuild = path.resolve(opts?.cwd ?? '') === apiRoot;
    record({ step: isBuild ? 'build-local-service' : 'compile-main', command });
    return { status: isBuild ? Number(process.env.DOZU_STUB_BUILD_STATUS ?? 0) : 0 };
};
childProcess.spawn = () => {
    record({ step: 'open-electron' });
    const child = new EventEmitter();
    child.kill = () => {};
    setImmediate(() => child.emit('exit', 0));
    return child;
};
// the build outputs dev.cjs looks for need not be there
fs.existsSync = () => true;
