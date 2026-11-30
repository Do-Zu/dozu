import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import sanitize from 'sanitize-filename';
import { generateConfig } from '@/config/generate.config';
import {
  assertOwnedDataFilename,
  ensureOwnedDataDirectory,
  isDesktopRuntime,
} from '@/config/runtimePaths.config';

// Ensure upload directory exists
ensureOwnedDataDirectory(generateConfig.uploadDir);

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    try {
      ensureOwnedDataDirectory(generateConfig.uploadDir);
      cb(null, generateConfig.uploadDir);
    } catch (error) {
      cb(error instanceof Error ? error : new Error(String(error)), '');
    }
  },
  filename: function (req, file, cb) {
    try {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
      if (!isDesktopRuntime) {
        cb(null, `${uniqueSuffix}-${file.originalname}`);
        return;
      }

      const safeName = sanitize(file.originalname) || 'upload';
      const fileName = `${uniqueSuffix}-${safeName}`;
      cb(null, assertOwnedDataFilename(generateConfig.uploadDir, fileName));
    } catch (error) {
      cb(error instanceof Error ? error : new Error(String(error)), '');
    }
  },
});

// Configure multer for handling large files
export const uploadMiddleware = multer({
  storage,
  limits: {
    fileSize: generateConfig.maxFileSize, // 50MB in bytes
  },
  fileFilter: (req, file, cb) => {
    // Optional: Add file type validation if needed
    cb(null, true);
  },
});

export const errorHandlerMiddleware = (
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        error: 'File too large',
        message: `File size exceeds the ${generateConfig.maxFileSize / 1024 / 1024}MB limit`,
      });
    }
  }
  next(err);
};
