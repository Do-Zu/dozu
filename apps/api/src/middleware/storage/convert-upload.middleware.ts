import path from 'node:path';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import sanitize from 'sanitize-filename';
import {
    assertOwnedDataFilename,
    ensureOwnedDataDirectory,
    isDesktopRuntime,
} from '@/config/runtimePaths.config';
import { CONVERT_CONFIG, SupportedExtension } from '@/services/convert/config/convert.config';

// Initialize directories on module load
ensureOwnedDataDirectory(CONVERT_CONFIG.UPLOAD_DIR);
ensureOwnedDataDirectory(CONVERT_CONFIG.OUTPUT_DIR);

/**
 * Multer configuration for file uploads
 * Implements Single Responsibility Principle
 */
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        try {
            ensureOwnedDataDirectory(CONVERT_CONFIG.UPLOAD_DIR);
            cb(null, CONVERT_CONFIG.UPLOAD_DIR);
        } catch (error) {
            cb(error instanceof Error ? error : new Error(String(error)), '');
        }
    },
    filename: (req, file, cb) => {
        try {
            if (!isDesktopRuntime) {
                cb(null, `${uuidv4()}${path.extname(file.originalname)}`);
                return;
            }

            const safeExtension = sanitize(path.extname(file.originalname));
            const uniqueName = `${uuidv4()}${safeExtension}`;
            cb(null, assertOwnedDataFilename(CONVERT_CONFIG.UPLOAD_DIR, uniqueName));
        } catch (error) {
            cb(error instanceof Error ? error : new Error(String(error)), '');
        }
    },
});

export const uploadMiddleware = multer({
    storage: storage,
    limits: { fileSize: CONVERT_CONFIG.MAX_FILE_SIZE },
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const isSupported = CONVERT_CONFIG.SUPPORTED_EXTENSIONS.includes(ext as SupportedExtension);

        if (!isSupported) {
            return cb(
                new Error(
                    `Unsupported file format. Supported formats: ${CONVERT_CONFIG.SUPPORTED_EXTENSIONS.join(', ')}`
                )
            );
        }

        cb(null, true);
    },
});
