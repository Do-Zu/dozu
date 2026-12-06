import path from 'node:path';
import type { PlatformInputs, PlatformLayer } from './types';

// Windows: %APPDATA%\Dozu. Paths stay as JavaScript strings (UTF-16) end to end and are never
// round-tripped through a code page, so folders such as C:\Users\Nguyễn Văn\AppData work.
export const win32Platform: PlatformLayer = {
    id: 'win32',
    quitWhenAllWindowsClosed: true,
    resolveDataDir({ appDataPath, override }: PlatformInputs): string {
        const base = override && override.trim() ? override : path.win32.join(appDataPath, 'Dozu');
        if (!path.win32.isAbsolute(base) || !/^([a-zA-Z]:\\|\\\\)/.test(path.win32.normalize(base))) {
            throw new Error(`Data folder must be an absolute Windows path: ${base}`);
        }
        return path.win32.normalize(base);
    },
};
