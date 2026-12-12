#!/usr/bin/env node
// Puts the embedding model files (ADR 0006) where the Local Service looks for them, verified by SHA256.
// The files are not in git (~127 MB). Run from the repo root:
//   pnpm --filter api-services model:fetch                      download from Hugging Face (pinned revision, ~127 MB)
//   pnpm --filter api-services model:fetch -- --from <folder>   copy from a folder that already has them
//   ... --dest <folder>                                         somewhere else than apps/api/models/<model>
// Files already present with the right SHA256 are left alone. The list is pinned to src/embedding/model.ts by a test.
const crypto = require('node:crypto');
const fs = require('node:fs');
const https = require('node:https');
const path = require('node:path');

const MODEL = {
    id: 'sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2',
    revision: '86741b4e3f5cb7765a600d3a3d55a0f6a6cb443d',
    folder: 'paraphrase-multilingual-MiniLM-L12-v2',
    files: [
        { path: 'onnx/model_quint8_avx2.onnx', bytes: 118453870, sha256: '98a01d88b7de996cdea58c32ca71208c09968d143798814b2ea09d3439dc334f' },
        { path: 'tokenizer.json', bytes: 9081518, sha256: '2c3387be76557bd40970cec13153b3bbf80407865484b209e655e5e4729076b8' },
        { path: 'tokenizer_config.json', bytes: 480, sha256: 'cac868512d555e9ac37a33c28300d36931ae4b5ddff43f1ca9bdacfe6fcd9dc8' },
    ],
};
module.exports = { MODEL };

const sha256 = (file) =>
    new Promise((resolve, reject) => {
        const hash = crypto.createHash('sha256');
        fs.createReadStream(file).on('data', (c) => hash.update(c)).on('error', reject).on('end', () => resolve(hash.digest('hex')));
    });
const isGood = async (file, entry) => fs.existsSync(file) && fs.statSync(file).size === entry.bytes && (await sha256(file)) === entry.sha256;

function download(url, to, redirects = 5) {
    return new Promise((resolve, reject) => {
        https
            .get(url, { headers: { 'user-agent': 'dozu-model-fetch' } }, (res) => {
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
                    res.resume();
                    resolve(download(new URL(res.headers.location, url).toString(), to, redirects - 1));
                    return;
                }
                if (res.statusCode !== 200) {
                    res.resume();
                    reject(new Error(`${url} answered ${res.statusCode}`));
                    return;
                }
                const out = fs.createWriteStream(to);
                res.pipe(out);
                out.on('finish', () => out.close(resolve));
                out.on('error', reject);
            })
            .on('error', reject);
    });
}

async function main() {
    const args = process.argv.slice(2);
    const arg = (name) => {
        const i = args.indexOf(name);
        return i >= 0 ? args[i + 1] : undefined;
    };
    const from = arg('--from');
    const dest = path.resolve(arg('--dest') ?? path.join(__dirname, '..', 'models', MODEL.folder));
    console.log(`embedding model -> ${dest}`);

    const todo = [];
    for (const entry of MODEL.files) {
        const file = path.join(dest, entry.path);
        if (await isGood(file, entry)) console.log(`  ok        ${entry.path}`);
        else todo.push(entry);
    }
    if (!todo.length) return console.log('All model files are present and verified.');
    if (!from) console.log(`Downloading ${(todo.reduce((s, e) => s + e.bytes, 0) / 1e6).toFixed(1)} MB from huggingface.co (${MODEL.id} @ ${MODEL.revision.slice(0, 8)})`);

    for (const entry of todo) {
        const file = path.join(dest, entry.path);
        const tmp = `${file}.part`;
        fs.mkdirSync(path.dirname(file), { recursive: true });
        if (from) fs.copyFileSync(path.join(path.resolve(from), entry.path), tmp);
        else await download(`https://huggingface.co/${MODEL.id}/resolve/${MODEL.revision}/${entry.path}`, tmp);
        if (!(await isGood(tmp, entry))) {
            fs.rmSync(tmp, { force: true });
            throw new Error(`${entry.path}: size or SHA256 does not match the pinned file`);
        }
        fs.renameSync(tmp, file);
        console.log(`  ${from ? 'copied' : 'fetched'}   ${entry.path}`);
    }
    console.log('All model files are present and verified.');
}

if (require.main === module) {
    main().catch((e) => {
        console.error(`model:fetch failed: ${e.message}`);
        process.exit(1);
    });
}
