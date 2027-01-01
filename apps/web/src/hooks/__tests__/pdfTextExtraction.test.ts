import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import usePdfReader, { type ExtractResult } from '../usePdfReader';
import useReaderFile from '../useReaderFile';

// The real pdf.js, in the build that runs in Node; the worker path the hooks set is a browser URL.
vi.mock('pdfjs-dist', async () => {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    // verbosity 0: errors only, the hand-written PDF below sets off warnings that say nothing about the text.
    return { getDocument: (data: ArrayBuffer) => getDocument({ data, verbosity: 0 }), GlobalWorkerOptions: {} };
});

/** A one-page PDF with one text line per entry, as a paragraph wraps in a real document. */
const pdfFile = (lines: string[]) => {
    const content = `BT /F1 12 Tf 72 720 Td ${lines.map((line) => `(${line}) Tj 0 -16 Td`).join(' ')} ET`;
    const source = [
        '%PDF-1.4',
        '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
        '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
        '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
        `4 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj`,
        '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
        'trailer << /Root 1 0 R >>',
        '%%EOF',
    ].join('\n');
    return new File([source], 'osmosis.pdf', { type: 'application/pdf' });
};

/** Runs a hook once and hands back what it returned. */
const runHook = <T>(hook: () => T): T => {
    let result: T | undefined;
    const Probe = () => {
        result = hook();
        return null;
    };
    renderToStaticMarkup(createElement(Probe));
    if (!result) throw new Error('The hook did not run');
    return result;
};

const file = pdfFile(['Water moves across the cell', 'membrane by osmosis. The', 'rate depends on temperature']);
const wrapped = 'Water moves across the cell\nmembrane by osmosis. The\nrate depends on temperature';

describe('text taken from a PDF with wrapped lines', () => {
    beforeAll(() => {
        vi.stubGlobal(
            'FileReader',
            class {
                onload?: (event: { target: { result: ArrayBuffer } }) => void;
                readAsArrayBuffer(blob: Blob) {
                    void blob.arrayBuffer().then((result) => this.onload?.({ target: { result } }));
                }
            },
        );
    });
    afterAll(() => {
        vi.unstubAllGlobals();
    });

    it('keeps the line breaks for a topic material, whole document and page range', async () => {
        const results: ExtractResult[] = [];
        const reader = runHook(() =>
            usePdfReader({
                onExtractFullSuccess: (result) => results.push(result),
                onExtractRangeSuccess: (result) => results.push(result),
            }),
        );

        await reader.extractPdfToText(file);
        await reader.extractPdfToTextByRange(file, { startPage: 1, endPage: 1 });

        expect(results).toHaveLength(2);
        expect(results[0].text).toContain(wrapped);
        expect(results[0].pageTexts[0].text).toContain(wrapped);
        expect(results[1].text).toContain(wrapped);
        expect(results[1].pageTexts[0].text).toContain(wrapped);
    });

    it('keeps the line breaks for the file reader, whole document and page range', async () => {
        const reader = runHook(() => useReaderFile(file));
        const onSuccess = vi.fn();

        await reader.execute(file, { onSuccess });
        const range = await reader.extractTextByRange(1, 1);

        expect(onSuccess).toHaveBeenCalledWith(expect.stringContaining(wrapped), file);
        expect(range).toContain(wrapped);
    });
});
