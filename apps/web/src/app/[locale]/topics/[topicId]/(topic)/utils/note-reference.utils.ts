import { IContentReference } from '../types/note.type';

class NoteReferenceUtils {
    /**
     * Encode reference data to base64 string for HTML attribute
     */
    encodeReference(reference: IContentReference): string {
        try {
            return btoa(JSON.stringify(reference));
        } catch {
            return '';
        }
    }

    /**
     * Decode reference data from base64 string
     */
    decodeReference(encoded: string): IContentReference | null {
        try {
            if (!encoded) return null;
            return JSON.parse(atob(encoded));
        } catch {
            return null;
        }
    }

    /**
     * Get reference from HTML paragraph element
     */
    getReferenceFromElement(element: HTMLElement): IContentReference | null {
        const encodedRef = element.getAttribute('data-reference');
        return this.decodeReference(encodedRef || '');
    }

    /**
     * Format reference as human-readable text
     */
    formatReference(reference: IContentReference | null): string {
        if (!reference) return '';

        const parts: string[] = [];

        if (reference.type === 'youtube' || reference.type === 'media') {
            if (reference.timestamp != null) {
                const minutes = Math.floor(reference.timestamp / 60);
                const seconds = Math.floor(reference.timestamp % 60);
                parts.push(`⏱ ${minutes}:${seconds.toString().padStart(2, '0')}`);
            }
        }

        if (reference.type === 'file') {
            if (reference.page) {
                parts.push(`Page ${reference.page}`);
            }
        }

        if (reference.type === 'youtube') {
            parts.push('YouTube');
        } else if (reference.type === 'media') {
            parts.push('Media');
        } else if (reference.type === 'file') {
            parts.push('PDF');
        }

        return parts.join(' • ');
    }

    /** What the chip in front of a referenced line shows: a time, or a PDF page number. */
    formatPosition(seconds: number): string {
        const total = Math.floor(seconds);
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor((total % 3600) / 60);
        const rest = (total % 60).toString().padStart(2, '0');
        return hours ? `${hours}:${minutes.toString().padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
    }

    /** The lines of a note that point at a time in the lesson, in the order they are written. */
    getMoments(html: string): { timestamp: number; text: string }[] {
        const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#039': "'" };
        return Array.from(html.matchAll(/<p\b[^>]*\bdata-reference="([^"]*)"[^>]*>([\s\S]*?)<\/p>/g)).flatMap(
            (match) => {
                const timestamp = this.decodeReference(match[1]!)?.timestamp;
                if (timestamp == null) return [];
                const text = match[2]!
                    .replace(/<[^>]*>/g, '')
                    .replace(/&(amp|lt|gt|quot|nbsp|#039);/g, (_, name: string) => entities[name]!);
                return [{ timestamp, text }];
            },
        );
    }

    /**
     * Get the origin content URL for navigation
     */
    getOriginUrl(reference: IContentReference): string | null {
        if (reference.type === 'youtube' && reference.videoId && reference.timestamp != null) {
            const id = encodeURIComponent(reference.videoId);
            return `https://www.youtube.com/watch?v=${id}&t=${Math.floor(reference.timestamp)}s`;
        }

        return null;
    }
}

const noteReferenceUtilsInstance = new NoteReferenceUtils();

export default noteReferenceUtilsInstance;
