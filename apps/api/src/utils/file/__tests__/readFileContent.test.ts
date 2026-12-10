import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readFileContent, splitTextIntoChunks } from '@/utils/file/file.util';

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

const pdfFixture = path.join(__dirname, '../../../services/pdf/__tests__/fixtures/two-pages.pdf');

let dir: string;
beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-read-file-'));
});
afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
});

describe('readFileContent', () => {
    it('reads the text of an uploaded PDF', async () => {
        const content = await readFileContent(pdfFixture);

        expect(content).toContain('[PDF Document: 2 pages');
        expect(content).toContain('Photosynthesis converts light into chemical energy.');
        expect(content).toContain('Mitochondria produce ATP for the cell.');
    });

    it('says so when a PDF has no text to extract', async () => {
        const empty = path.join(dir, 'blank.pdf');
        fs.writeFileSync(empty, fs.readFileSync(pdfFixture).subarray(0, 0));

        const content = await readFileContent(empty);

        expect(content).toMatch(/could not be extracted|cannot be extracted/);
    });

    it('reads plain text files as they are', async () => {
        const file = path.join(dir, 'notes.txt');
        fs.writeFileSync(file, 'xin chào thế giới');

        expect(await readFileContent(file)).toBe('xin chào thế giới');
    });

    it('returns null for a file that does not exist', async () => {
        expect(await readFileContent(path.join(dir, 'missing.pdf'))).toBeNull();
    });
});

describe('splitTextIntoChunks', () => {
    it('splits on word boundaries into pieces no longer than the chunk size', () => {
        const chunks = splitTextIntoChunks('alpha beta gamma delta', 11);

        expect(chunks).toEqual(['alpha beta', 'gamma delta']);
    });

    it('returns the whole text when it fits in one chunk', () => {
        expect(splitTextIntoChunks('short text', 100)).toEqual(['short text']);
    });

    it('cuts a word that is longer than the chunk size rather than looping forever', () => {
        expect(splitTextIntoChunks('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij']);
    });

    it('returns no chunks for empty text', () => {
        expect(splitTextIntoChunks('', 10)).toEqual([]);
    });
});
