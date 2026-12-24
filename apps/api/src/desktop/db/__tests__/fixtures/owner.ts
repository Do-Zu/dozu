// Test fixture: a stand-in Local Service. Opens the database, prints "found <topic names>" for what it holds, then
// inserts a topic every few ms and prints "acked <n>" after each committed insert. Run with tsx's loader by
// processLifecycle.test.ts; not a test itself.
import fs from 'node:fs';
import { openDesktopDatabase } from '@/desktop/db/desktopDatabase';

const dataDir = process.argv[2];

(async () => {
    const database = await openDesktopDatabase({ dataDir, backup: false });
    await database.client.exec(
        `insert into users (email, username, password_hash) values ('owner@local', 'owner-${process.pid}', 'x') on conflict do nothing`
    );
    const [{ user_id }] = (await database.client.query<{ user_id: number }>(`select user_id from users limit 1`)).rows;
    console.log(`opened pid=${process.pid} recoveredStaleLock=${database.recoveredStaleLock}`);
    const { rows } = await database.client.query<{ name: string }>(`select name from topics`);
    console.log(`found ${JSON.stringify(rows.map(row => row.name))}`);
    let n = rows.length;
    const writeForever = async () => {
        for (;;) {
            await database.client.query(`insert into topics (user_id, name) values ($1, $2)`, [user_id, `t${++n}`]);
            // Synchronous, so the ack has left this process before the next insert starts: a hard kill can leave at
            // most one commit that was never acknowledged.
            fs.writeSync(1, `acked ${n}\n`);
            await new Promise(resolve => setTimeout(resolve, 5));
        }
    };
    if (process.argv[3] === 'write') await writeForever();
    else await database.close();
})().catch(error => {
    console.log(`REFUSED ${error.name}: ${error.message}`);
    process.exit(3);
});
