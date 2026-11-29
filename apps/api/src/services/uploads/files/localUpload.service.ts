import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { assertOwnedDataFilename, assertOwnedDataFilePath, runtimePaths } from '@/config/runtimePaths.config';
import { BadRequest, NotFoundError } from '@/core/error';
import { type localUploadTable } from '@/models/localUpload.model';
import { findOwnedLocalUpload, insertLocalUpload } from '@/repositories/localUpload.repo';

const toUploadResponse = (upload: typeof localUploadTable.$inferSelect) => ({
    id: upload.fileId,
    fileKey: upload.fileId,
    fileName: upload.originalName,
    originalName: upload.originalName,
    fileSize: upload.sizeBytes,
    mimeType: upload.mimeType,
    uploadedAt: upload.createdAt,
    status: 'completed' as const,
});

export const persistLocalUpload = async (file: Express.Multer.File, ownerId: number) => {
    const relativeFilename = assertOwnedDataFilename(runtimePaths.uploads, file.filename);
    const storedPath = assertOwnedDataFilePath(path.join(runtimePaths.uploads, relativeFilename));
    if (storedPath !== assertOwnedDataFilePath(file.path)) {
        throw new BadRequest('Upload destination does not match the desktop storage directory');
    }

    const upload = await insertLocalUpload({
        fileId: randomUUID(),
        ownerId,
        relativeFilename,
        originalName: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: file.size,
    });
    return toUploadResponse(upload);
};

const requireOwnedLocalUpload = async (ownerId: number, fileId: string) => {
    if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(fileId) || fileId.length !== 36) {
        throw new BadRequest('Invalid local file ID');
    }
    const upload = await findOwnedLocalUpload(ownerId, fileId);
    if (!upload) throw new NotFoundError('File not found');
    return upload;
};

export const getLocalUploadInfo = async (ownerId: number, fileId: string) => {
    return toUploadResponse(await requireOwnedLocalUpload(ownerId, fileId));
};

export const resolveLocalUploadDownload = async (ownerId: number, fileId: string) => {
    const upload = await requireOwnedLocalUpload(ownerId, fileId);
    const filename = assertOwnedDataFilename(runtimePaths.uploads, upload.relativeFilename);
    return {
        filePath: path.join(runtimePaths.uploads, filename),
        originalName: upload.originalName,
    };
};
