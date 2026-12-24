import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findPreset } from '../providerPresets';

const root = path.resolve(__dirname, '../../../..');
const preset = findPreset('chatgpt')!;

describe('the ChatGPT preset', () => {
    it('signs in, and links the usage page the Local Service names in its errors', () => {
        expect(preset.authMode).toBe('sign-in');
        const definition = fs.readFileSync(path.join(root, 'api/src/ai/providers/chatgpt.ts'), 'utf8');
        expect(definition).toContain(`'${preset.manageUsageUrl}'`);
    });
});
