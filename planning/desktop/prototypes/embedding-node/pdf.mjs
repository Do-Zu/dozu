// THROWAWAY: make an en/vi PDF with an embedded TrueType font, extract with unpdf, check text fidelity + token counts.
import { readFileSync, writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { extractText, getDocumentProxy } from "unpdf";
import { load } from "./embedder.mjs";
const edge = JSON.parse(readFileSync(new URL("./edge-inputs.json", import.meta.url), "utf8"));
const pages = [edge[2] + " " + edge[2], edge[3] + " " + edge[3], "Mixed page. " + edge[1] + " Định luật thứ hai của Newton: F = m·a."];
const fontPath = process.argv[2] || "C:/Windows/Fonts/arial.ttf";
const doc = await PDFDocument.create(); doc.registerFontkit(fontkit);
const font = await doc.embedFont(readFileSync(fontPath), { subset: true });
const wrap = (t, w) => { const out = []; let line = ""; for (const word of t.split(" ")) { const c = line ? line + " " + word : word; if (font.widthOfTextAtSize(c, 11) > w) { out.push(line); line = word; } else line = c; } out.push(line); return out; };
for (const p of pages) { const pg = doc.addPage([595, 842]); let y = 800; for (const l of wrap(p.replace(/[🚀📚学习]/gu, ""), 500)) { pg.drawText(l, { x: 48, y, size: 11, font }); y -= 15; } }
const bytes = await doc.save(); writeFileSync(new URL("./samples/sample-en-vi.pdf", import.meta.url), bytes);
let t = performance.now();
const pdf = await getDocumentProxy(new Uint8Array(bytes));
const { totalPages, text } = await extractText(pdf, { mergePages: false });
const ms = performance.now() - t;
const m = await load();
const norm = (s) => s.replace(/\s+/g, " ").trim();
const res = text.map((x, i) => {
  const src = norm(pages[i].replace(/[🚀📚学习]/gu, "")), got = norm(x);
  const toks = m.ids(got).length, full = m.ids(got.slice(0)).length; // ids() already truncates to 128
  return { page: i + 1, chars: got.length, exactMatch: got === src, isNFC: got === got.normalize("NFC"), matchAfterNFC: got.normalize("NFC") === src.normalize("NFC"),
    fullTokens: null, tokensUsed: toks, sample: got.slice(0, 90) };
});
// full token count without truncation
import("@huggingface/tokenizers").then(async ({ Tokenizer }) => {
  const tk = new Tokenizer(JSON.parse(readFileSync(new URL("./models/tokenizer.json", import.meta.url))), JSON.parse(readFileSync(new URL("./models/tokenizer_config.json", import.meta.url))));
  res.forEach((r, i) => { r.fullTokens = tk.encode(norm(text[i]), { add_special_tokens: false }).ids.length + 2; r.fractionEmbedded = +(Math.min(128, r.fullTokens) / r.fullTokens).toFixed(2); });
  console.log(JSON.stringify({ unpdf: JSON.parse(readFileSync(new URL("./node_modules/unpdf/package.json", import.meta.url))).version, totalPages, extractMs: Math.round(ms), pages: res }, null, 1));
});
