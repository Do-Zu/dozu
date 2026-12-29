/**
 * Turns what the answer writers wrote (`answers-<id>.json`, one file per board) into the file `run.ts --answers` reads.
 * The retest set (`writerPackets.ts --retest`) has three tries of one learner: `try2` is checked with `try1` as its earlier
 * try, and `try3` with `try1` and `try2`. Other kinds are first tries.
 *
 *   npx tsx --tsconfig scripts/whiteboard-eval/tsconfig.json scripts/whiteboard-eval/buildAnswers.ts --from <folder> --out <answers.json>
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

interface Written {
    kind: string;
    text: string;
}

export interface GivenAnswer extends Written {
    previous?: string[];
}

/** The answers of one board, with the earlier tries of `try2` and `try3` filled in. */
export function withTries(written: Written[]): GivenAnswer[] {
    const text = (kind: string) => written.find(item => item.kind === kind)?.text;
    return written.map(item => {
        if (item.kind === 'try2' && text('try1')) return { ...item, previous: [text('try1')!] };
        if (item.kind === 'try3' && text('try1') && text('try2')) return { ...item, previous: [text('try1')!, text('try2')!] };
        return item;
    });
}

function argument(name: string): string | undefined {
    const at = process.argv.indexOf(`--${name}`);
    return at === -1 ? undefined : process.argv[at + 1];
}

if (require.main === module) {
    const from = resolve(argument('from') ?? '');
    if (!argument('from') || !argument('out')) throw new Error('Give --from <folder of answers-<id>.json> and --out <answers.json>.');
    const result: Record<string, GivenAnswer[]> = {};
    for (const file of readdirSync(from).filter(name => /^answers-.+\.json$/.test(name))) {
        const id = file.replace(/^answers-/, '').replace(/\.json$/, '');
        result[id] = withTries(JSON.parse(readFileSync(join(from, file), 'utf8')) as Written[]);
    }
    writeFileSync(resolve(argument('out')!), JSON.stringify(result, null, 2));
    console.log(`${Object.keys(result).length} boards, ${Object.values(result).flat().length} answers`);
}
