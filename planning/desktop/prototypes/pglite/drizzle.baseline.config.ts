// PROTOTYPE: generate a fresh baseline from today's apps/api/src/models (no DB needed).
import { defineConfig } from 'drizzle-kit';
export default defineConfig({
  out: 'D:/product/dozu/planning/desktop/prototypes/pglite/out/baseline',
  schema: 'D:/product/dozu/apps/api/src/models',
  dialect: 'postgresql',
});
