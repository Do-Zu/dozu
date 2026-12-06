// PROTOTYPE, wipe me. Runs REAL apps/api repository code (unchanged) against PGlite.
// Run with cwd = apps/api so tsx picks up its tsconfig "@/*" paths.
//   DB_MODE=socket  DATABASE_URL=postgres://postgres@127.0.0.1:PORT/postgres  -> unchanged node-postgres Pool over pglite-socket
//   DB_MODE=inproc  PGLITE_DIR=<dir>  -> pg.Pool swapped for PGlite's in-process node-postgres adapter (models a 1-line drizzleClient change)
import { createRequire } from 'node:module';
const appRequire = createRequire('D:/product/dozu/apps/api/package.json');
const mode = process.env.DB_MODE || 'socket';
let pglite: any;
if (mode === 'inproc') {
  const protoRequire = createRequire('D:/product/dozu/planning/desktop/prototypes/pglite/package.json');
  const { PGlite } = protoRequire('@electric-sql/pglite');
  const { createPgConfig } = protoRequire('@electric-sql/pglite/node-postgres');
  pglite = await PGlite.create({ dataDir: process.env.PGLITE_DIR });
  const pg = appRequire('pg');
  const Orig = pg.Pool;
  pg.Pool = class extends Orig { constructor(_cfg: any) { super(createPgConfig(pglite)); } };
}
if (mode === 'drizzle-pglite') {
  // Swap drizzle-orm/node-postgres' drizzle() for drizzle-orm/pglite's (same app copy of drizzle-orm) -> models changing the driver import.
  const protoRequire = createRequire('D:/product/dozu/planning/desktop/prototypes/pglite/package.json');
  const { PGlite } = protoRequire('@electric-sql/pglite');
  pglite = await PGlite.create({ dataDir: process.env.PGLITE_DIR });
  const np = appRequire('drizzle-orm/node-postgres');
  const { drizzle: drizzlePglite } = appRequire('drizzle-orm/pglite');
  const wrapped = { ...np, drizzle: (_pool: any, cfg: any) => drizzlePglite(pglite, cfg) };
  const Module = appRequire('node:module');
  const origLoad = Module._load;
  Module._load = function (req: string, ...rest: any[]) { return req === 'drizzle-orm/node-postgres' ? wrapped : origLoad.call(this, req, ...rest); };
}
const { sql } = appRequire('drizzle-orm');
const { db, closeDb } = await import('@/libs/drizzleClient.lib');
const topicRepo = (await import('@/repositories/topic.repo')).default;
const flashcardRepo = (await import('@/repositories/flashcard.repo')).default;
const { quizRepo } = await import('@/repositories/quiz/quiz.repo');
const { scheduleRepo } = await import('@/repositories/schedule/schedule.repo');
const results: any[] = [];
async function step(name: string, fn: () => Promise<any>) {
  const t = performance.now();
  try { const r = await fn(); results.push({ step: name, ok: true, ms: +(performance.now() - t).toFixed(1), sample: JSON.stringify(r)?.slice(0, 90) }); return r; }
  catch (e: any) { results.push({ step: name, ok: false, ms: +(performance.now() - t).toFixed(1), error: `[${e.cause?.code ?? e.code}] ${e.cause?.message ?? e.message}` }); }
}
const tag = Date.now();
const u: any = await step('seed user (raw sql)', async () => (await db().execute(sql`insert into users (username, email) values (${'Nguyễn Văn ' + tag}, ${tag + '@local'}) returning user_id`)).rows[0]);
const userId = u.user_id;
const topic: any = await step('topicRepo.createTopicForUser', () => topicRepo.createTopicForUser({ userId, name: 'Lịch sử Việt Nam', description: 'thử' } as any));
const topicId = topic.topicId;
const cards: any = await step('flashcardRepo.insertFlashcards (tx-less)', () => flashcardRepo.insertFlashcards([1, 2, 3].map(i => ({ topicId, front: `Câu ${i}`, back: `Đáp ${i}` })) as any));
await step('seed tracking rows (raw sql, enum cast)', () => db().execute(sql`insert into item_spaced_repetition_tracking (item_id,user_id,topic_id,type,status,next_review) select flashcard_id, ${userId}, ${topicId}, 'flashcard', 'review', now() - interval '1 day' from flashcards where topic_id=${topicId}`));
await step('flashcardRepo.getFlashcardsForTopic', () => flashcardRepo.getFlashcardsForTopic(topicId));
await step('flashcardRepo.toggleStar', () => flashcardRepo.toggleStar(cards[0].flashcardId));
await step('topicRepo.getTopicsForUser (raw sql COUNT/CASE)', () => topicRepo.getTopicsForUser(userId, new Date().toISOString()));
await step('topicRepo.getStatisticFlashcard', () => topicRepo.getStatisticFlashcard({ userId, topicId, dueDate: new Date().toISOString() }));
const quizId: any = await step('quizRepo.createQuizWithQuestions', () => quizRepo.createQuizWithQuestions({ topicId, name: 'Kiểm tra', description: 'x' } as any));
await step('quizRepo.getQuizById (relational query API)', () => quizRepo.getQuizById(quizId));
await step('quizRepo.getReviewQuiz', () => quizRepo.getReviewQuiz(topicId, userId));
await step('quizRepo.getQuizStatistics', () => quizRepo.getQuizStatistics(topicId));
await step('quizRepo.getQuizTypeCounts', () => quizRepo.getQuizTypeCounts(topicId, userId));
await step('scheduleRepo.getListItemTrackingByUserIdInWeek', () => scheduleRepo.getListItemTrackingByUserIdInWeek(userId, '2000-01-01', '2100-01-01'));
await step('db.transaction commit (drizzle)', () => db().transaction(async (tx: any) => { await flashcardRepo.deleteFlashcards([cards[1].flashcardId], tx); }));
await step('db.transaction rollback (drizzle)', async () => {
  try { await db().transaction(async (tx: any) => { await topicRepo.deleteTopicById(topicId, tx); throw new Error('boom'); }); } catch (e: any) { if (e.message !== 'boom') throw e; }
  return (await topicRepo.getTopicById(topicId))?.topicId === topicId ? 'topic survived rollback' : 'ROLLBACK LOST';
});
await step('10 concurrent repo calls (pool fan-out)', async () => (await Promise.all(Array.from({ length: 10 }, () => topicRepo.getTopicsForUser(userId, new Date().toISOString())))).length);
await step('concurrent tx + read (isolation)', async () => {
  let inTx = false;
  const p1 = db().transaction(async (tx: any) => { inTx = true; await tx.execute(sql`update topics set name='TX' where topic_id=${topicId}`); await new Promise(r => setTimeout(r, 200)); });
  await new Promise(r => setTimeout(r, 50));
  const t = performance.now();
  const r = await db().execute(sql`select name from topics where topic_id=${topicId}`);
  const readMs = Math.round(performance.now() - t);
  await p1; return { inTx, readDuringTx: r.rows[0].name, readMs };
});
await step('other conn writes while tx open, tx rolls back', async () => {
  const p1 = db().transaction(async (tx: any) => { await tx.execute(sql`update topics set name='ROLLED' where topic_id=${topicId}`); await new Promise(r => setTimeout(r, 200)); throw new Error('boom'); }).catch(() => 'rolled back');
  await new Promise(r => setTimeout(r, 50));
  await db().execute(sql`update topics set description='outside' where topic_id=${topicId}`);
  await p1; return (await db().execute(sql`select name, description from topics where topic_id=${topicId}`)).rows[0];
});
console.table(results.map(r => ({ ...r, sample: undefined })));
console.log(JSON.stringify(results));
await closeDb(); if (pglite) await pglite.close();
process.exit(0);
