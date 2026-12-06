// PROTOTYPE, wipe me. Fresh desktop baseline (generated from src/models by drizzle-kit) via the official drizzle-orm/pglite migrator.
// mode: vector -> load pgvector, apply as generated
//       floats -> no extension; vector(384) -> real[] and drop the hnsw index (the "plain float array" decision)
// --nofix: do not reorder the unique_setting_user index before the composite FK (shows the app's order bug)
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import fs from 'node:fs'; import path from 'node:path';
const mode = process.argv[2] || 'floats';
const dir = path.resolve(process.argv.find(a => a.startsWith('--dir='))?.slice(6) || `data/dữ liệu/Học viên/baseline-${mode}`);
const migDir = path.resolve(`out/baseline-${mode}`);
fs.rmSync(migDir, { recursive: true, force: true });
fs.cpSync('out/baseline', migDir, { recursive: true });
const f = path.join(migDir, '0000_desktop_baseline.sql');
let parts = fs.readFileSync(f, 'utf8').split('--> statement-breakpoint');
if (!process.argv.includes('--nofix')) {
  const ui = parts.findIndex(x => x.includes('"unique_setting_user"'));
  const [u] = parts.splice(ui, 1);
  const fk = parts.findIndex(x => x.includes('user_topic_settings_setting_id_user_id_anki_settings'));
  parts.splice(fk, 0, '\n' + u.trim() + '\n');
}
if (mode === 'floats') parts = parts.map(x => x.replace(/vector\(384\)/g, 'real[]')).filter(x => !/USING hnsw/.test(x));
fs.writeFileSync(f, parts.join('--> statement-breakpoint'));
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.dirname(dir), { recursive: true });
const extensions = mode === 'vector' ? { vector: (await import('@electric-sql/pglite-pgvector')).vector } : {};
const t0 = performance.now();
const client = await PGlite.create({ dataDir: dir, extensions });
if (mode === 'vector') await client.exec('CREATE EXTENSION IF NOT EXISTS vector');
const t1 = performance.now();
try {
  await migrate(drizzle(client), { migrationsFolder: migDir });
  console.log('MIGRATE OK', mode, 'open', Math.round(t1 - t0), 'ms, migrate', Math.round(performance.now() - t1), 'ms');
} catch (e) { console.log('MIGRATE FAILED', mode, e.cause?.code ?? e.code, e.cause?.message ?? e.message); }
const r = await client.query(`select (select count(*)::int from information_schema.tables where table_schema='public') tables,
 (select count(*)::int from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' and t.typtype='e') enums,
 (select count(*)::int from drizzle.__drizzle_migrations) applied`);
console.log(dir, r.rows[0]);
await client.close();
