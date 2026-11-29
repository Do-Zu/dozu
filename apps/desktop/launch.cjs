const { spawn } = require('node:child_process');
const path = require('node:path');

const executable = process.env.DOZU_ELECTRON_EXECUTABLE;
if (!executable || !path.isAbsolute(executable) || path.basename(executable).toLowerCase() !== 'electron.exe') {
    throw new Error('Set DOZU_ELECTRON_EXECUTABLE to the staged Windows Electron executable.');
}

const env = { ...process.env };
for (const name of ['ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS', 'NODE_PATH']) delete env[name];
const child = spawn(executable, [__dirname], { env, shell: false, stdio: 'inherit' });
child.on('error', () => {
    process.stderr.write('Could not start the staged Electron runtime.\n');
    process.exitCode = 1;
});
child.on('exit', (code) => { process.exitCode = code ?? 1; });
