import { defineConfig } from 'drizzle-kit';

// Generates the Desktop App migrations (no database needed). Run from apps/api:
//   pnpm db:generate:desktop
// Paths are relative to apps/api: drizzle-kit globs the schema path, which breaks on Windows
// absolute paths with backslashes.
export default defineConfig({
    out: './src/desktop/db/migrations',
    schema: './src/desktop/db/schema/index.ts',
    dialect: 'postgresql',
});
