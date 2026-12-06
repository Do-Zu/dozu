// PROTOTYPE, wipe me. Applies the real drizzle migrations to a fresh on-disk PGlite at a Vietnamese+space path.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
const MIG = path.resolve('../../../../dozu-api-service/drizzle');
const dir = path.resolve(process.argv[2] || 'data/dữ liệu/Học viên/db');
const withVector = process.argv.includes('--vector');
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(path.dirname(dir), { recursive: true });
let extensions = {};
if (withVector) extensions.vector = (await import('@electric-sql/pglite-pgvector')).vector;
const t0 = performance.now();
const db = await PGlite.create({ dataDir: dir, extensions });
console.log('opened', dir, Math.round(performance.now() - t0), 'ms');
if (withVector) await db.exec('CREATE EXTENSION IF NOT EXISTS vector');
const journal = JSON.parse(fs.readFileSync(path.join(MIG, 'meta/_journal.json'), 'utf8'));
const failures = []; let ok = 0;
for (const e of journal.entries) {
  const sql = fs.readFileSync(path.join(MIG, e.tag + '.sql'), 'utf8');
  const stmts = sql.split('--> statement-breakpoint').map(s => s.trim()).filter(Boolean);
  for (const [i, s] of stmts.entries()) {
    try { await db.exec(s); ok++; }
    catch (err) { failures.push({ file: e.tag, i, code: err.code, msg: err.message, stmt: s.slice(0, 160).replace(/\s+/g, ' ') }); }
  }
}
console.log(JSON.stringify({ withVector, ok, failed: failures.length }, null, 1));
for (const f of failures) console.log(`- ${f.file}#${f.i} [${f.code}] ${f.msg}\n    ${f.stmt}`);
const { rows } = await db.query(`select count(*)::int n from information_schema.tables where table_schema='public'`);
console.log('public tables:', rows[0].n);
await db.close();
