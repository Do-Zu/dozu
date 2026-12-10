/**
 * PDF text extraction for the Local Service (ADR 0005: files are read as text).
 *
 * This is the only module that talks to `unpdf`. Callers pass the bytes of a PDF and get the text
 * back, so the extraction library can change without touching the flows that read uploaded files.
 */

export interface PdfText {
    /** Text of each page, in page order. */
    pages: string[];
    /** All pages joined with a blank line between them. */
    text: string;
    pageCount: number;
}

// The API resolves modules the CommonJS way, which cannot see unpdf's ESM-only type exports, so the
// small part of the unpdf API used here is described by hand.
interface Unpdf {
    extractText(data: Uint8Array, options: { mergePages: false }): Promise<{ totalPages: number; text: string[] }>;
}

// unpdf is ESM-only and the API compiles to CommonJS: the real `import()` lives in a plain .cjs file.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { loadUnpdf } = require('./unpdf.loader.cjs') as { loadUnpdf: () => Promise<Unpdf> };

export async function extractPdfText(data: Uint8Array): Promise<PdfText> {
    const { extractText } = await loadUnpdf();
    // pdf.js takes ownership of the buffer it is given, so hand it a copy the caller can still use.
    const { totalPages, text } = await extractText(new Uint8Array(data), { mergePages: false });
    return { pages: text, text: text.join('\n\n'), pageCount: totalPages };
}
