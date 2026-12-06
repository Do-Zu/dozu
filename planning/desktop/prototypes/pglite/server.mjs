// PROTOTYPE, wipe me. PGlite on disk exposed over the Postgres wire protocol (pglite-socket) on 127.0.0.1.
// usage: node server.mjs <dataDir> [port=0] [maxConnections=1]
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
const [dir, port = '0', maxc = '1'] = process.argv.slice(2);
const db = await PGlite.create({ dataDir: dir });
const server = new PGLiteSocketServer({ db, port: +port, host: '127.0.0.1', maxConnections: +maxc });
server.addEventListener?.('error', e => console.error('server error', e.detail ?? e));
await server.start();
const addr = server.getServerConn?.() ?? server.server?.address?.();
console.log('READY', JSON.stringify(addr));
const stop = async () => { await server.stop(); await db.close(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('message', m => m === 'stop' && stop());
