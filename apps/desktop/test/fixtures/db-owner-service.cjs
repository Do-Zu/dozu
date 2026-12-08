// Local Service stand-in that opens the real PGlite database through apps/api's desktop db module (run with tsx).
const path = require('path');
const api = path.resolve(__dirname, '..', '..', '..', 'api');
process.env.TSX_TSCONFIG_PATH = path.join(api, 'tsconfig.json');
require(require.resolve('tsx/cjs/api', { paths: [api] })).register();
require(path.join(api, 'src', 'desktop', 'db', '__tests__', 'fixtures', 'ownerService.ts'));
