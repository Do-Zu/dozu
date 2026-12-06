// PROTOTYPE, wipe me. pglite-socket with maxConnections=1 vs a pg.Pool of 10.
import pg from 'pg';
import { spawn } from 'node:child_process';
const maxc = process.argv[2] || '1';
const srv = spawn(process.execPath, ['server.mjs', 'data/conn' + maxc, '54331', maxc], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => srv.stdout.on('data', d => String(d).includes('READY') && r()));
const pool = new pg.Pool({ connectionString: 'postgres://postgres@127.0.0.1:54331/postgres', max: 10, connectionTimeoutMillis: 3000 });
const t = performance.now();
const res = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => pool.query('select pg_sleep(0.1), $1::int i', [i])));
console.log(JSON.stringify({ maxConnections: maxc, ms: Math.round(performance.now() - t), ok: res.filter(r => r.status === 'fulfilled').length, errors: [...new Set(res.filter(r => r.status === 'rejected').map(r => r.reason.message))] }));
await pool.end().catch(() => {}); srv.kill();
