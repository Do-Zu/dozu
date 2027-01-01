import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const { explainTrialEnv } = createRequire(__filename)('../scripts/explain-trial.cjs') as {
    explainTrialEnv: (env: Record<string, string | undefined>) => Record<string, string>;
};
const NAME = 'NEXT_PUBLIC_DOZU_WHITEBOARD_EXPLAIN';
const read = (path: string) => readFileSync(resolve(__dirname, '..', path), 'utf8');

describe('the step-by-step "Why it works" in the UI that is built', () => {
    it('is on when nothing is set, and a value that is set wins', () => {
        expect(explainTrialEnv({})).toEqual({ [NAME]: '1' });
        expect(explainTrialEnv({ [NAME]: '' })).toEqual({ [NAME]: '1' });
        expect(explainTrialEnv({ [NAME]: '0' })).toEqual({ [NAME]: '0' });
        expect(explainTrialEnv({ [NAME]: '1' })).toEqual({ [NAME]: '1' });
    });

    it('is given to the build of the UI', () => {
        expect(read('scripts/build-ui.cjs')).toMatch(/env: \{ \.\.\.process\.env, \.\.\.explainTrialEnv\(process\.env\),/);
    });

    it('is off in the installers of the release workflow, and the value reaches the build through turbo', () => {
        const workflow = read('../../.github/workflows/desktop-windows.yml').replace(/\r\n/g, '\n');
        const step = workflow.split('\n      - ').find((part) => part.includes('turbo run build --filter=dozu-desktop'));
        expect(step).toMatch(new RegExp(`env:\\n\\s+(#.*\\n\\s+)?${NAME}: '0'`));
        expect(JSON.parse(read('../../turbo.json')).tasks.build.env).toContain('NEXT_PUBLIC_*');
    });
});
