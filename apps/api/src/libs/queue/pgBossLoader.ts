/**
 * pg-boss ships ESM only and the Local Service compiles to CommonJS. This is the one place that
 * loads it, with a real dynamic import (kept as `import()` by the Node16 emit in jest, and resolved
 * by Node's require(esm) in the compiled service).
 */
export type PgBossModule = typeof import('pg-boss');

export const loadPgBoss = (): Promise<PgBossModule> => import('pg-boss');
