// Test fixture: a stand-in Local Service. Opens the database, then inserts a topic every few ms and prints
// "acked <n>" after each committed insert. Run through tsx by processLifecycle.test.ts; not a test itself.
import { openDesktopDatabase } from '@/desktop/db/desktopDatabase';

const dataDir = process.argv[2];

(async () => {
    const database = await openDesktopDatabase({ dataDir, backup: false });
    await database.client.exec(
        `insert into users (email, username, password_hash) values ('owner@local', 'owner-${process.pid}', 'x') on conflict do nothing`
    );
    const [{ user_id }] = (await database.client.query<{ user_id: number }>(`select user_id from users limit 1`)).rows;
    console.log(`opened pid=${process.pid} recoveredStaleLock=${database.recoveredStaleLock}`);
    let n = (await database.client.query<{ n: number }>(`select count(*)::int as n from topics`)).rows[0].n;
    const writeForever = async () => {
        for (;;) {
            await database.client.query(`insert into topics (user_id, name) values ($1, $2)`, [user_id, `t${++n}`]);
            console.log(`acked ${n}`);
            await new Promise(resolve => setTimeout(resolve, 5));
        }
    };
    if (process.argv[3] === 'write') await writeForever();
    else await database.close();
})().catch(error => {
    console.log(`REFUSED ${error.name}: ${error.message}`);
    process.exit(3);
});
