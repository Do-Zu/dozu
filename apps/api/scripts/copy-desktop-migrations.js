// tsc does not copy .sql/.json files; the Desktop App reads its migrations from disk at startup.
const fs = require('node:fs/promises');
const path = require('node:path');

const from = path.resolve(__dirname, '../src/desktop/db/migrations');
const to = path.resolve(__dirname, '../dist/desktop/db/migrations');

// Website builds (Vercel, Docker, Lambda) may not carry the desktop folder: nothing to copy then.
if (!require('node:fs').existsSync(from)) process.exit(0);

// fs.promises.cp, not cpSync: cpSync silently fails on Windows for non-ASCII paths (Node 22).
fs.cp(from, to, { recursive: true }).catch(error => {
    console.error('Could not copy desktop migrations:', error);
    process.exit(1);
});
