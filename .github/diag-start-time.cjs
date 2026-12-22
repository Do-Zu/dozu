// TEMPORARY: how long does reading a process start time through PowerShell take on a runner, and why does it fail?
const { execFileSync, spawn } = require('node:child_process');
const child = spawn(process.execPath, ['-e', 'setTimeout(()=>{}, 60000)']);
child.once('spawn', () => {
    for (const [name, args] of [
        ['as in dataDirLock', ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${child.pid}).StartTime.ToUniversalTime().ToString('o')`]],
        ['again (warm)', ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${child.pid}).StartTime.ToUniversalTime().ToString('o')`]],
        ['nothing to do', ['-NoProfile', '-NonInteractive', '-Command', '1']],
    ]) {
        const t = Date.now();
        try {
            const out = execFileSync('powershell.exe', args, { encoding: 'utf8', timeout: 90000, windowsHide: true });
            console.log(`${name}: ${Date.now() - t} ms -> ${JSON.stringify(out.trim())}`);
        } catch (e) {
            console.log(`${name}: ${Date.now() - t} ms ERROR ${e.code ?? ''} ${e.message}\nstderr: ${e.stderr ?? ''}\nstdout: ${e.stdout ?? ''}`);
        }
    }
    child.kill();
});
