import { darwinPlatform, linuxPlatform } from './posix';
import type { PlatformLayer } from './types';
import { win32Platform } from './win32';

export type { PlatformInputs, PlatformLayer } from './types';

export function platformFor(id: NodeJS.Platform = process.platform): PlatformLayer {
    if (id === 'win32') return win32Platform;
    if (id === 'darwin') return darwinPlatform;
    return linuxPlatform;
}
