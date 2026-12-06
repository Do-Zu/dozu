// PROTOTYPE, wipe me. PGlite starts postgres with "-F" (fsync off). Drop it and measure commit cost.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const defaults = PGlite.defaultStartParams ?? ["--single","-F","-O","-j","-c","search_path=public","-c","exit_on_error=false","-c","log_checkpoints=false","-c","max_worker_processes=0","-c","max_parallel_workers=0","-c","max_parallel_workers_per_gather=0","-c","io_method=sync","-c","max_parallel_maintenance_workers=0"];
for (const variant of ['default', 'fsync-on']) {
  const dir = `data/dữ liệu/fsync-${variant}`; fs.rmSync(dir, { recursive: true, force: true });
  const opts = { dataDir: dir, ...(variant === 'fsync-on' ? { startParams: defaults.filter(p => p !== '-F') } : {}) };
  const t0 = performance.now();
  const db = await PGlite.create(opts);
  const openMs = Math.round(performance.now() - t0);
  const v = (await db.query(`select current_setting('fsync') f`)).rows[0];
  await db.exec('create table t (n int primary key, p text)');
  const t = performance.now();
  for (let i = 0; i < 500; i++) await db.query('insert into t values ($1, $2)', [i, 'x'.repeat(500)]);
  console.log(JSON.stringify({ variant, fsync: v.f, initdbOpenMs: openMs, commitsPerSec: Math.round(500 / ((performance.now() - t) / 1000)), hasStaticDefaults: !!PGlite.defaultStartParams }));
  await db.close();
  const t2 = performance.now(); const db3 = await PGlite.create(opts); const reopenMs = Math.round(performance.now() - t2);
  console.log('  reopen', reopenMs, 'ms rows', (await db3.query('select count(*)::int c from t')).rows[0].c); await db3.close();
}
