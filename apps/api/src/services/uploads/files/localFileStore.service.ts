import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { Readable, Transform } from 'stream';
import { pipeline } from 'stream/promises';
import sanitize from 'sanitize-filename';
import { v4 as uuidv4 } from 'uuid';
import type { Express } from 'express';
import { config } from '@/config/env.config';
import { generateConfig } from '@/config/generate.config';
import { BadRequest, DatabaseError, Forbidden, InternalServerError, NotFoundError } from '@/core/error';
import { insertInputSet } from '@/repositories/inputSet.repo';
import { PresignedUrlRequest, PresignedUrlResponse } from '@/types/uploads/upload.types';
import { CONTENT_TYPE_INPUT_SET } from '@/types/inputSet/inputSet.type';
import { ALLOWED_MEDIA_EXT, ALLOWED_MEDIA_MIME_TYPES } from '@/utils/file/file.constant';
import logger from '@/utils/logger';

/**
 * Default allowed MIME types for file uploads
 */
const DEFAULT_ALLOWED_MIME_TYPES = [
    // Documents
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    // Text files
    'text/plain',
    'text/csv',
    'text/markdown',
    'application/json',
    'text/html',
    'text/xml',
    // Images
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/bmp',
    'image/webp',
    'image/svg+xml',
    // Archives
    'application/zip',
    'application/x-rar-compressed',
    'application/x-7z-compressed',
    'application/x-tar',
    'application/gzip',
].concat(ALLOWED_MEDIA_MIME_TYPES);

/**
 * Default allowed file extensions
 */
const DEFAULT_ALLOWED_EXTENSIONS = ['.pdf', '.doc', '.docx', '.txt', '.md', '.jpeg', '.png', '.jpg'].concat(
    ALLOWED_MEDIA_EXT
);

/** What the Learner's files are limited to. */
export interface FileLimits {
    maxFileSize: number;
    allowedMimeTypes: string[];
    allowedExtensions: string[];
}

/** A stored file read back by key. */
export interface FileDownloadResult {
    fileId: string;
    fileName: string;
    content: Buffer;
    contentType: string;
    size: number;
    lastModified?: Date;
}

export interface LocalFileStoreOptions {
    /** Folder the files live in (under the Learner's data folder). */
    rootDir: string;
    /** Origin this service is reached at; signed URLs point here. */
    baseUrl: string;
    now?: () => number;
    /** Signs URLs. Random per process by default, so signed URLs do not outlive the service. */
    secret?: string;
    maxFileSize?: number;
}

type SignedOperation = 'put' | 'get';

const FILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UPLOAD_PATH = '/api/upload/local/';

/**
 * File storage for the Local Service: files are kept on disk in the Learner's data folder. It replaces
 * Cloudflare R2. A file key is `<uuid>:<file name>`; the upload and download links are short-lived,
 * HMAC-signed URLs of this service, so a plain PUT/GET to them works without an access token.
 */
export class LocalFileStore {
    private readonly rootDir: string;
    private readonly baseUrl: string;
    private readonly now: () => number;
    private readonly secret: string;
    private readonly limits: FileLimits;

    constructor(options: LocalFileStoreOptions) {
        this.rootDir = options.rootDir;
        this.baseUrl = options.baseUrl.replace(/\/+$/, '');
        this.now = options.now ?? Date.now;
        this.secret = options.secret ?? crypto.randomBytes(32).toString('hex');
        this.limits = {
            maxFileSize: options.maxFileSize ?? generateConfig.maxFileSize,
            allowedMimeTypes: DEFAULT_ALLOWED_MIME_TYPES,
            allowedExtensions: DEFAULT_ALLOWED_EXTENSIONS,
        };
    }

    /** A signed URL the client PUTs the file to, plus the key the file will be stored under. */
    public createUploadTarget(request: PresignedUrlRequest, expiresInMinutes = 5): PresignedUrlResponse {
        this.validatePresignedUrlRequest(request);

        const fileId = uuidv4();
        const fileKey = `${fileId}:${request.fileName}`;

        return {
            uploadUrl: this.signedUrl('put', fileKey, expiresInMinutes),
            fileId,
            fileKey,
            expiresIn: expiresInMinutes * 60,
            conditions: { maxFileSize: this.limits.maxFileSize, allowedContentTypes: this.limits.allowedMimeTypes },
        };
    }

    /** A signed URL the file can be read from (by this service, or by anything the Learner runs locally). */
    public createDownloadUrl(fileKey: string, expiresInMinutes = 1440): { downloadUrl: string; expiresIn: number } {
        this.locate(fileKey);
        return { downloadUrl: this.signedUrl('get', fileKey, expiresInMinutes), expiresIn: expiresInMinutes * 60 };
    }

    /** Throws unless `sig` is a live signature of this operation on this key. */
    public verifySignature(operation: SignedOperation, fileKey: string, expires: unknown, sig: unknown): void {
        const given = typeof sig === 'string' ? Buffer.from(sig) : Buffer.alloc(0);
        const expected = Buffer.from(this.sign(operation, fileKey, String(expires)));
        if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
            throw new Forbidden('Invalid signature');
        }
        if (!Number.isFinite(Number(expires)) || Number(expires) < this.now()) {
            throw new Forbidden('This link has expired');
        }
    }

    /** Stores the bytes of `stream` under `fileKey`; refuses more than the size limit and leaves nothing behind. */
    public async saveStream(fileKey: string, stream: Readable, contentType: string): Promise<void> {
        const { dir, file } = this.locate(fileKey);
        const partial = `${file}.${crypto.randomBytes(4).toString('hex')}.part`;
        let size = 0;
        const limit = this.limits.maxFileSize;

        await fs.promises.mkdir(dir, { recursive: true });
        try {
            await pipeline(
                stream,
                new Transform({
                    transform(chunk: Buffer, _encoding, callback) {
                        size += chunk.length;
                        if (size > limit) {
                            callback(new BadRequest(`File exceeds the maximum allowed size of ${(limit / 1024 / 1024).toFixed(2)}MB`));
                            return;
                        }
                        callback(null, chunk);
                    },
                }),
                fs.createWriteStream(partial)
            );
            await fs.promises.rename(partial, file);
            await fs.promises.writeFile(path.join(dir, '.meta.json'), JSON.stringify({ contentType }));
        } catch (error) {
            await fs.promises.rm(partial, { force: true });
            if (error instanceof BadRequest) throw error;
            logger.error(`Error storing file: ${error instanceof Error ? error.message : String(error)}`);
            throw new InternalServerError('Failed to store file');
        }
    }

    /** Stores a multer in-memory file (feedback image) and returns its key and a download URL. */
    public async saveBuffer(file: Express.Multer.File): Promise<{ fileKey: string; downloadUrl: string }> {
        if (!file.buffer) throw new BadRequest('File buffer is required');

        const fileKey = `${uuidv4()}:${file.originalname}`;
        await this.saveStream(fileKey, Readable.from([file.buffer]), file.mimetype);

        return { fileKey, downloadUrl: this.createDownloadUrl(fileKey, 7 * 24 * 60).downloadUrl };
    }

    public async read(fileKey: string): Promise<FileDownloadResult> {
        const { dir, file, fileId, fileName } = this.locate(fileKey);

        try {
            const [content, stat] = await Promise.all([fs.promises.readFile(file), fs.promises.stat(file)]);
            let contentType = 'application/octet-stream';
            try {
                contentType = JSON.parse(await fs.promises.readFile(path.join(dir, '.meta.json'), 'utf8')).contentType ?? contentType;
            } catch {
                // no content type recorded
            }
            return { fileId, fileName, content, contentType, size: content.length, lastModified: stat.mtime };
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new NotFoundError('File not found');
            throw new InternalServerError('Failed to read file');
        }
    }

    public async completeSingleFileUpload({
        fileName,
        fileSize,
        contentType,
        fileKey,
        userId,
    }: {
        fileName: string;
        fileSize: number;
        contentType: string;
        fileKey: string;
        userId: number;
    }) {
        try {
            return await insertInputSet({
                userId,
                title: fileName,
                contentType: CONTENT_TYPE_INPUT_SET.FILE,
                metadata: { contentType, fileSize, fileKey },
            });
        } catch {
            throw new DatabaseError('Failed to complete single file upload');
        }
    }

    /** Maps a key to its place on disk. The key must be `<uuid>:<name>`, so it can never point outside `rootDir`. */
    private locate(fileKey: string): { dir: string; file: string; fileId: string; fileName: string } {
        const separator = typeof fileKey === 'string' ? fileKey.indexOf(':') : -1;
        const fileId = separator > 0 ? fileKey.slice(0, separator) : '';
        const originalName = separator > 0 ? fileKey.slice(separator + 1) : '';
        const fileName = sanitize(originalName);

        if (!FILE_ID.test(fileId) || !fileName) throw new BadRequest('Invalid file key');

        const dir = path.join(this.rootDir, fileId.toLowerCase());
        return { dir, file: path.join(dir, fileName), fileId, fileName: originalName };
    }

    private signedUrl(operation: SignedOperation, fileKey: string, expiresInMinutes: number): string {
        const expires = String(this.now() + expiresInMinutes * 60 * 1000);
        const sig = this.sign(operation, fileKey, expires);
        return `${this.baseUrl}${UPLOAD_PATH}${encodeURIComponent(fileKey)}?expires=${expires}&sig=${sig}`;
    }

    private sign(operation: SignedOperation, fileKey: string, expires: string): string {
        return crypto.createHmac('sha256', this.secret).update(`${operation}\n${fileKey}\n${expires}`).digest('hex');
    }

    /**
     * Validate presigned URL request
     * @param request - Presigned URL request
     * @private
     */
    private validatePresignedUrlRequest(request: PresignedUrlRequest): void {
        if (!request.fileName || request.fileName.trim() === '') {
            throw new BadRequest('fileName is required');
        }

        if (!request.fileSize || request.fileSize <= 0) {
            throw new BadRequest('fileSize must be a positive number');
        }

        if (!request.fileType || request.fileType.trim() === '') {
            throw new BadRequest('fileType is required');
        }

        if (!request.contentType || request.contentType.trim() === '') {
            throw new BadRequest('contentType is required');
        }

        // Validate file size
        if (request.fileSize > this.limits.maxFileSize!) {
            throw new BadRequest(
                `File size ${(request.fileSize / 1024 / 1024).toFixed(2)}MB exceeds maximum allowed size of ${(this.limits.maxFileSize! / 1024 / 1024).toFixed(2)}MB`
            );
        }

        // Validate content type
        if (this.limits.allowedMimeTypes && !this.limits.allowedMimeTypes.includes(request.contentType)) {
            throw new BadRequest(
                `Content type ${request.contentType} is not allowed. Allowed types: ${this.limits.allowedMimeTypes.join(', ')}`
            );
        }

        // Validate file extension
        const fileExtension = path.extname(request.fileName).toLowerCase();
        if (this.limits.allowedExtensions && !this.limits.allowedExtensions.includes(fileExtension)) {
            throw new BadRequest(
                `File extension ${fileExtension} is not allowed. Allowed extensions: ${this.limits.allowedExtensions.join(', ')}`
            );
        }
    }
}

// Where the Local Service can be reached: BACKEND_BASE_URL when set, else the address it listens on.
const baseUrl = process.env.BACKEND_BASE_URL?.trim() ? config.backendBaseUrl : `http://${config.server.host}:${config.server.port}`;

export const localFileStore = new LocalFileStore({ rootDir: path.join(generateConfig.uploadDir, 'files'), baseUrl });
