import fs from 'node:fs';
import path from 'node:path';
import { extractPdfText } from '@/services/pdf/pdfText.service';

const fixture = (name: string) => fs.readFileSync(path.join(__dirname, 'fixtures', name));

describe('extractPdfText', () => {
    it('returns the text of every page and the page count', async () => {
        const result = await extractPdfText(fixture('two-pages.pdf'));

        expect(result.pageCount).toBe(2);
        expect(result.pages).toHaveLength(2);
        expect(result.pages[0]).toContain('Photosynthesis converts light into chemical energy.');
        expect(result.pages[1]).toContain('Mitochondria produce ATP for the cell.');
    });

    it('joins the pages into one text, in page order', async () => {
        const { text } = await extractPdfText(fixture('two-pages.pdf'));

        expect(text.indexOf('Photosynthesis')).toBeGreaterThanOrEqual(0);
        expect(text.indexOf('Mitochondria')).toBeGreaterThan(text.indexOf('Photosynthesis'));
    });

    it('accepts a plain Uint8Array as well as a Buffer', async () => {
        const result = await extractPdfText(new Uint8Array(fixture('two-pages.pdf')));

        expect(result.pageCount).toBe(2);
    });

    it('rejects bytes that are not a PDF', async () => {
        await expect(extractPdfText(Buffer.from('this is not a pdf'))).rejects.toThrow();
    });
});
