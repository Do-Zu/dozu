import { idbGetObjectUrl } from './indexedDbAudio';

/**
 * The address an audio element can play a saved sound from, or `undefined` when the stored file is gone. The desktop
 * media-src policy allows blob: but not data:, so both IndexedDB files and data: URLs become blob: URLs, which the
 * caller revokes.
 */
export async function playableSoundSrc(src: string): Promise<string | undefined> {
    if (src.startsWith('indexeddb:')) return idbGetObjectUrl(src.slice('indexeddb:'.length));
    if (!src.startsWith('data:')) return src;

    const comma = src.indexOf(',');
    const type = src.slice('data:'.length, comma).split(';')[0];
    const bytes = Uint8Array.from(atob(src.slice(comma + 1)), (char) => char.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type }));
}
