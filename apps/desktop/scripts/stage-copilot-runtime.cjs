// Copies the Copilot runtime, unmodified, to dist/resources/copilot for the installer to put at <resources>/copilot
// (ADR 0011). The version is the one apps/api has installed.
//   node scripts/stage-copilot-runtime.cjs [platform-arch]
const fs = require('fs');
const path = require('path');

const here = path.resolve(__dirname, '..');
const platform = process.argv[2] || `${process.platform}-${process.arch}`;

// the platform package sits beside the SDK that asks for it
const sdk = fs.realpathSync(path.resolve(here, '..', 'api', 'node_modules', '@microsoft', 'copilot-sdk'));
const source = path.join(path.dirname(sdk), `copilot-sdk-${platform}`);
if (!fs.existsSync(source)) {
    console.error(`No Copilot runtime for ${platform}: ${source} is missing. Run pnpm install on that platform.`);
    process.exit(1);
}

const target = path.join(here, 'dist', 'resources', 'copilot');
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(fs.realpathSync(source), target, { recursive: true, dereference: true });
fs.copyFileSync(path.join(here, 'licenses', 'copilot-runtime.txt'), path.join(target, 'LICENSE.txt'));

const { version } = require(path.join(target, 'package.json'));
console.log(`[stage-copilot] runtime ${version} for ${platform} -> ${target}`);
