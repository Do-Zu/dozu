import pako from 'pako';

/**
 * Compresses text content using pako with maximum compression
 * This reduces payload size as much as possible before sending
 *
 * @param text The text content to compress
 * @returns Compressed binary data as string
 */
export const compressContent = (text: string): string => {
    if (!text || text.length === 0) {
        return '';
    }

    try {
        // Convert string to Uint8Array
        const textBytes = new TextEncoder().encode(text);

        // Compress the bytes with maximum level and optimal settings
        const compressedBytes = pako.deflate(textBytes, {
            level: 9, // Maximum compression level
            windowBits: 15, // Maximum window size
            memLevel: 9, // Maximum memory level
            strategy: 0, // Default strategy works best for text
        });

        // Convert to binary string representation for maximum efficiency
        return Array.from(compressedBytes)
            .map((byte) => String.fromCharCode(byte))
            .join('');
    } catch (error) {
        if (process.env.NODE_ENV === 'development') {
            console.error('Error compressing content:', error);
        }
        // Fall back to original text if compression fails
        return text;
    }
};
