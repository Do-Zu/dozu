// youtubei.js is ESM-only and the API compiles to CommonJS, where TypeScript rewrites every `import()` in a
// .ts file into `require()`. This plain CommonJS file keeps a real dynamic import (tsc does not
// touch it; scripts/copy-esm-loaders.js copies it next to the compiled service).
module.exports = { loadYoutubei: () => import('youtubei.js') };
