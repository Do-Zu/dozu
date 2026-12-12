import { Router } from 'express';
import { globalAsyncHandler } from '@/middleware/handler/handler.v2';
import { registerRoute } from '../register.routes';
import { uploadFileController } from '@/controllers/uploads/upload.file.controller';
import { authMiddleware } from '@/middleware/auth.middleware';
import {
    validateFileId,
    validateFileIds,
    validateCleanupRequest,
    validateTextEncoding,
    validateSingleFileUpload,
    validateMultipleFilesUpload,
    validatePresignedUrlRequest,
    validateFileKey,
    validateExpirationMinutes,
} from '@/middleware/validations/upload.validation';

const router = Router();

// Apply global async handler
globalAsyncHandler(router);

// Signed local URLs (see LocalFileStore): the signature is the authorization, so no access token is needed.
// In the Desktop App they also need the launch token, like every /api request (index.ts, launchTokenGuard).
router.put('/local/:fileKey', uploadFileController.putSignedFile.bind(uploadFileController));
router.get('/local/:fileKey', uploadFileController.getSignedFile.bind(uploadFileController));

// Apply authentication middleware to all routes
router.use(authMiddleware);

// Single file upload routes
router.post(
    '/single',
    uploadFileController.getSingleUploadMiddleware('file'),
    validateSingleFileUpload(),
    uploadFileController.uploadSingleFile
);

// Multiple files upload routes
router.post(
    '/multiple',
    uploadFileController.getMultipleUploadMiddleware('files', 10),
    validateMultipleFilesUpload(),
    uploadFileController.uploadMultipleFiles.bind(uploadFileController)
);

// File management routes
// router.get('/', uploadFileController.getAllFiles.bind(uploadFileController));
router.get('/stats', uploadFileController.getUploadStats.bind(uploadFileController));
router.get('/:fileId', validateFileId(), uploadFileController.getFileInfo.bind(uploadFileController));
router.get('/:fileId/download', validateFileId(), uploadFileController.downloadFile.bind(uploadFileController));

router.get(
    '/:fileId/text',
    validateFileId(),
    validateTextEncoding(),
    uploadFileController.getFileAsText.bind(uploadFileController)
);

// File operations
router.delete('/:fileId', validateFileId(), uploadFileController.deleteFile.bind(uploadFileController));
router.delete('/batch', validateFileIds(), uploadFileController.deleteMultipleFiles.bind(uploadFileController));

// Cleanup operations
router.post('/cleanup', validateCleanupRequest(), uploadFileController.cleanupOldFiles.bind(uploadFileController));

// Presigned URL routes
router.post(
    '/presigned-url',
    validatePresignedUrlRequest(),
    uploadFileController.generatePresignedUrl.bind(uploadFileController)
);

router.get('/file/:fileKey', validateFileKey(), uploadFileController.getStoredFile.bind(uploadFileController));

router.get(
    '/file/:fileKey/download',
    validateFileKey(),
    uploadFileController.downloadStoredFile.bind(uploadFileController)
);

router.get(
    '/file/:fileKey/download-url',
    validateFileKey(),
    validateExpirationMinutes(),
    uploadFileController.generateDownloadUrl.bind(uploadFileController)
);

router.post('/file/single/complete', uploadFileController.completeSingleFileUpload.bind(uploadFileController));

// Register the route
registerRoute('/upload', router, {
    description: 'File upload and management API endpoints',
    version: 'v1',
    isEnabled: true,
});

export default router;
