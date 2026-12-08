// Test fixture for apps/desktop/scripts/db-ownership-smoke.cjs: a stand-in Local Service that owns the database
// the way the real one must: open (lock, restore), serve /health with the launch token, close on the shutdown message.
import http from 'node:http';
import { openDesktopDatabase } from '@/desktop/db/desktopDatabase';
import { closeDatabaseOnShutdownMessage } from '@/desktop/db/shutdown';

const log = (line: string) => console.log(`[owner] ${line}`);

(async () => {
    const database = await openDesktopDatabase({
        dataDir: process.env.DOZU_DATA_DIR!,
        log,
        backup: { intervalMs: Number(process.env.DOZU_BACKUP_INTERVAL_MS || 15 * 60_000) },
    });
    await database.client.exec(`insert into users (email, username, password_hash) values ('l@local', 'learner', 'x') on conflict do nothing`);
    await database.client.query(`insert into topics (user_id, name) values ((select min(user_id) from users), 'launch ${process.pid}')`);
    const { rows } = await database.client.query<{ n: number }>(`select count(*)::int as n from topics`);
    log(`opened pid=${process.pid} recoveredStaleLock=${database.recoveredStaleLock} restoredFrom=${database.restoredFrom ?? 'none'} topics=${rows[0].n}`);

    const server = http.createServer((req, res) => {
        res.statusCode = req.url === '/health' && req.headers['x-dozu-launch-token'] === process.env.DOZU_LAUNCH_TOKEN ? 200 : 401;
        res.end();
    });
    server.listen(Number(process.env.PORT), '127.0.0.1');
    closeDatabaseOnShutdownMessage((process as unknown as { parentPort?: { on: never } }).parentPort, async () => {
        log('shutdown requested; closing database');
        await database.close();
        log('database closed');
    });
})().catch(error => {
    console.error(`[owner] cannot start: ${error.name}: ${error.message}`);
    process.exit(3);
});
