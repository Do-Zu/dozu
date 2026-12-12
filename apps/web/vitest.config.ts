import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    // tsconfig keeps JSX for Next to compile; tests that render components need it compiled here.
    esbuild: { jsx: 'automatic' },
    resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
    test: { include: ['src/**/__tests__/**/*.test.ts'] },
});
