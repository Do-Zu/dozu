import fs from 'node:fs';
import path from 'node:path';
import { EMBEDDING_MODEL, resolveEmbeddingModelDir } from '../model';

/**
 * Tests that need the real model files (gitignored, ~127 MB; `pnpm --filter api-services model:fetch`). Without them
 * they are skipped with a warning, unless DOZU_REQUIRE_EMBEDDING_MODEL=1, which makes the missing model a failure.
 */
export const modelDir = resolveEmbeddingModelDir();
export const haveModel = EMBEDDING_MODEL.files.every(f => fs.existsSync(path.join(modelDir, f.path)));

export function describeWithModel(name: string, fn: () => void) {
    if (haveModel || process.env.DOZU_REQUIRE_EMBEDDING_MODEL === '1') return describe(name, fn);
    // eslint-disable-next-line no-console
    console.warn(`[embedding] skipped "${name}": no model files in ${modelDir} (run pnpm --filter api-services model:fetch)`);
    return describe.skip(name, fn);
}
