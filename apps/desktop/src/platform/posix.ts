import path from 'node:path';
import type { PlatformInputs, PlatformLayer } from './types';

// macOS and Linux are not release targets yet (ADR 0004); this keeps the seam honest.
const make = (id: 'darwin' | 'linux', quit: boolean): PlatformLayer => ({
    id,
    quitWhenAllWindowsClosed: quit,
    resolveDataDir({ appDataPath, override }: PlatformInputs): string {
        const base = override && override.trim() ? override : path.posix.join(appDataPath, 'Dozu');
        if (!path.posix.isAbsolute(base)) throw new Error(`Data folder must be an absolute path: ${base}`);
        return path.posix.normalize(base);
    },
});

export const darwinPlatform = make('darwin', false);
export const linuxPlatform = make('linux', true);
