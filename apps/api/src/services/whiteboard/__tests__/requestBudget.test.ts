/* eslint-disable no-undef */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileBudgetStore, createMemoryBudgetStore, createRequestBudget, RequestBudgetError } from '../requestBudget';

describe('the request budget', () => {
    it('counts each request taken and says how many are left', () => {
        const budget = createRequestBudget({ limit: 3, store: createMemoryBudgetStore() });
        expect(budget.used()).toBe(0);
        budget.take('one');
        budget.take('two');
        expect(budget.used()).toBe(2);
        expect(budget.left()).toBe(1);
    });

    it('refuses the request after the last one allowed, and does not count the refusal', () => {
        const budget = createRequestBudget({ limit: 2, store: createMemoryBudgetStore() });
        budget.take('one');
        budget.take('two');
        expect(() => budget.take('three')).toThrow(RequestBudgetError);
        expect(() => budget.take('four')).toThrow(/2 of 2/);
        expect(budget.used()).toBe(2);
    });

    it('keeps its count in a file, so a new process goes on from it', () => {
        const dir = mkdtempSync(join(tmpdir(), 'budget-'));
        try {
            const file = join(dir, 'ledger.jsonl');
            const first = createRequestBudget({ limit: 3, store: createFileBudgetStore(file) });
            first.take('practice: a');
            first.take('gate: b');

            const second = createRequestBudget({ limit: 3, store: createFileBudgetStore(file) });
            expect(second.used()).toBe(2);
            second.take('gate: c');
            expect(() => second.take('gate: d')).toThrow(RequestBudgetError);
            expect(readFileSync(file, 'utf8').trim().split('\n')).toHaveLength(3);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
