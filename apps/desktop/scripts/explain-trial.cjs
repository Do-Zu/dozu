// The step-by-step "Why it works" (apps/web/src/lib/whiteboard-explain.ts) is on in every UI built on a developer's computer, with
// nothing to set. The release workflow sets NEXT_PUBLIC_DOZU_WHITEBOARD_EXPLAIN to 0, so the installers learners get have it off.
// A value that is set always wins.
const NAME = 'NEXT_PUBLIC_DOZU_WHITEBOARD_EXPLAIN';
const explainTrialEnv = (env) => ({ [NAME]: env[NAME] || '1' });

module.exports = { explainTrialEnv };
