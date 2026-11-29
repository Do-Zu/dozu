import axios, { HttpStatusCode } from 'axios';
import Axios from '@/api/axios';
import { UploadApiResponse, UploadFileResponse } from '@/components/generative/types';
import { uploadApi } from './upload.api';
import { isDesktopBuild } from '@/configs/desktopRuntime';
import { isLocalFileId } from './studyFile.service';
// Types for upload functionality
export interface PresignedUrlRequest {
    fileName: string;
    fileSize: number;
    fileType: string;
    contentType: string;
}

export interface PresignedUrlResponse {
    uploadUrl: string;
    fileId: string;
    fileKey: string;
    expiresIn: number; // seconds
    conditions?: {
        maxFileSize: number;
        allowedContentTypes: string[];
    };
}

export interface UploadProgress {
    fileId: string;
    fileName: string;
    progress: number; // 0-100
    uploadedBytes: number;
    totalBytes: number;
    status: 'pending' | 'uploading' | 'completed' | 'error' | 'paused';
    error?: string;
    startTime?: Date;
    estimatedTimeRemaining?: number; // seconds
}

export interface MultipartUpload {
    uploadId: string;
    fileId: string;
    partSize: number;
    totalParts: number;
    completedParts: number;
    parts: UploadedPart[];
}

export interface UploadedPart {
    partNumber: number;
    etag: string;
    size: number;
}

export interface ICompleteResponseInsertInputSet {
    userId: number;
    setId: number;
    createdAt: Date | null;
    topicId: number | null;
    description: string | null;
    title: string;
    contentType: string | null;
    metadata: unknown;
}

// Configuration
const MULTIPART_THRESHOLD = 100 * 1024 * 1024; // 100MB - use multipart for files larger than this
const PART_SIZE = 10 * 1024 * 1024; // 10MB per part
const MAX_CONCURRENT_PARTS = 3; // Maximum concurrent part uploads

class UploadService {
    private uploadProgressCallbacks: Map<string, (progress: UploadProgress) => void> = new Map();
    private activeUploads: Map<string, AbortController> = new Map();
    private apiUpload;
    constructor() {
        this.apiUpload = uploadApi;
    }

    /**
     * Upload a file through the selected runtime's storage provider.
     */
    async uploadFile(file: File, onProgress?: (progress: UploadProgress) => void): Promise<UploadFileResponse> {
        const fileId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

        // Store progress callback
        if (onProgress) {
            this.uploadProgressCallbacks.set(fileId, onProgress);
        }

        try {
            if (isDesktopBuild) return await this.uploadDesktopFile(file, fileId);

            // Step 1: Request presigned URL
            const presignedUrlRequest: PresignedUrlRequest = {
                fileName: file.name,
                fileSize: file.size,
                fileType: this.getFileExtension(file.name),
                contentType: file.type,
            };

            //Presigned URL request
            const { data: presignedResponse } = await this.apiUpload.requestPresignedUrl(presignedUrlRequest);

            const uploadResult = await this.uploadFileOnCloudflareR2(file, presignedResponse, fileId);

            return uploadResult;
        } catch (error) {
            this.updateProgress(fileId, {
                fileId,
                fileName: file?.name,
                progress: 0,
                uploadedBytes: 0,
                totalBytes: file.size,
                status: 'error',
                error: error instanceof Error ? error.message : 'Upload failed',
            });
            throw error;
        } finally {
            // Cleanup
            this.uploadProgressCallbacks.delete(fileId);
            this.activeUploads.delete(fileId);
        }
    }

    private async uploadFileOnCloudflareR2(
        file: File,
        presignedResponse: PresignedUrlResponse,
        fileId: string,
    ): Promise<UploadFileResponse> {
        const abortController = new AbortController();
        this.activeUploads.set(fileId, abortController);

        const startTime = new Date();
        this.updateProgress(fileId, {
            fileId,
            fileName: file.name,
            progress: 0,
            uploadedBytes: 0,
            totalBytes: file.size,
            status: 'uploading',
            startTime,
        });

        try {
            const response = await axios.put(presignedResponse.uploadUrl, file, {
                headers: {
                    'Content-Type': file.type,
                },
                signal: abortController.signal,
                onUploadProgress: (progressEvent) => {
                    if (progressEvent.total) {
                        const progress = (progressEvent.loaded / progressEvent.total) * 100;
                        const elapsedTime = (Date.now() - startTime.getTime()) / 1000;
                        const uploadSpeed = progressEvent.loaded / elapsedTime;
                        const remainingBytes = progressEvent.total - progressEvent.loaded;
                        const estimatedTimeRemaining = remainingBytes / uploadSpeed;

                        this.updateProgress(fileId, {
                            fileId,
                            fileName: file.name,
                            progress: Math.round(progress),
                            uploadedBytes: progressEvent.loaded,
                            totalBytes: progressEvent.total,
                            status: 'uploading',
                            startTime,
                            estimatedTimeRemaining: Math.round(estimatedTimeRemaining),
                        });
                    }
                },
            });

            if (response && response?.status !== HttpStatusCode.Ok) {
                throw new Error(`Upload failed!`);
            }

            // Update progress to completed
            this.updateProgress(fileId, {
                fileId,
                fileName: file.name,
                progress: 100,
                uploadedBytes: file.size,
                totalBytes: file.size,
                status: 'completed',
                startTime,
            });

            return {
                fileName: file.name,
                originalName: file.name,
                fileSize: file.size,
                mimeType: file.type,
                status: 'completed',
                fileKey: presignedResponse?.fileKey,
            };
        } catch (error) {
            this.updateProgress(fileId, {
                fileId,
                fileName: file.name,
                progress: 0,
                uploadedBytes: 0,
                totalBytes: file.size,
                status: 'error',
                error: error instanceof Error ? error.message : 'Upload failed',
            });
            throw error;
        } finally {
            this.uploadProgressCallbacks.delete(fileId);
            this.activeUploads.delete(fileId);
        }
    }

    /**
     * Upload directly to the desktop API as multipart form data.
     */
    private async uploadDesktopFile(file: File, fileId: string): Promise<UploadFileResponse> {
        const abortController = new AbortController();
        this.activeUploads.set(fileId, abortController);

        const startTime = new Date();
        this.updateProgress(fileId, {
            fileId,
            fileName: file.name,
            progress: 0,
            uploadedBytes: 0,
            totalBytes: file.size,
            status: 'uploading',
            startTime,
        });

        try {
            // Create FormData for multer compatibility
            const formData = new FormData();

            // Ensure the file is properly appended with explicit filename
            formData.append('file', file, file.name);

            const { data: response } = await Axios.post<UploadApiResponse<UploadFileResponse>>(
                '/upload/single',
                formData,
                {
                    signal: abortController.signal,
                    headers: {
                        // Remove the default Content-Type to let Axios set multipart/form-data with boundary
                        'Content-Type': undefined,
                    },
                    transformRequest: [
                        function (data, headers) {
                            // Remove Content-Type header completely to let browser set it
                            delete headers['Content-Type'];
                            return data;
                        },
                    ],
                    onUploadProgress: (progressEvent) => {
                        if (progressEvent.total) {
                            const progress = (progressEvent.loaded / progressEvent.total) * 100;
                            const elapsedTime = (Date.now() - startTime.getTime()) / 1000;
                            const uploadSpeed = progressEvent.loaded / elapsedTime; // bytes per second
                            const remainingBytes = progressEvent.total - progressEvent.loaded;
                            const estimatedTimeRemaining = remainingBytes / uploadSpeed;

                            this.updateProgress(fileId, {
                                fileId,
                                fileName: file.name,
                                progress: Math.round(progress),
                                uploadedBytes: progressEvent.loaded,
                                totalBytes: progressEvent.total,
                                status: 'uploading',
                                startTime,
                                estimatedTimeRemaining: Math.round(estimatedTimeRemaining),
                            });
                        }
                    },
                },
            );

            if (!isLocalFileId(response?.data?.fileKey) || response.data.id !== response.data.fileKey) {
                throw new Error('Invalid desktop upload response');
            }

            this.updateProgress(fileId, {
                fileId,
                fileName: file.name,
                progress: 100,
                uploadedBytes: file.size,
                totalBytes: file.size,
                status: 'completed',
                startTime,
            });

            return response.data;
        } catch (error) {
            // console.error('Upload error:', error);
            if (axios.isCancel(error)) {
                throw new Error('Upload cancelled');
            }
            throw new Error(`Upload failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    }
    /**
     * Upload large file (>= 100MB) using multipart upload
     */
    // private async uploadLargeFile(
    //   file: File,
    //   presignedResponse: PresignedUrlResponse,
    //   fileId: string,
    // ): Promise<UploadFileResponse> {
    //   const totalParts = Math.ceil(file.size / PART_SIZE);
    //   const parts: UploadedPart[] = [];
    //   let completedParts = 0;
    //   let uploadedBytes = 0;
    //   const startTime = new Date();
    //   const abortController = new AbortController();
    //   this.activeUploads.set(fileId, abortController);

    //   this.updateProgress(fileId, {
    //     fileId,
    //     fileName: file.name,
    //     progress: 0,
    //     uploadedBytes: 0,
    //     totalBytes: file.size,
    //     status: 'uploading',
    //     startTime,
    //   });

    //   try {
    //     // Create upload promises with concurrency control
    //     const uploadPromises: Promise<UploadedPart>[] = [];
    //     const executingPromises: Promise<any>[] = [];

    //     for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
    //       const uploadPromise = this.uploadPart(
    //         file,
    //         presignedResponse,
    //         partNumber,
    //         fileId,
    //         abortController.signal,
    //       ).then((part) => {
    //         uploadedBytes += part.size;
    //         completedParts++;

    //         const progress = (uploadedBytes / file.size) * 100;
    //         const elapsedTime = (Date.now() - startTime.getTime()) / 1000;
    //         const uploadSpeed = uploadedBytes / elapsedTime;
    //         const remainingBytes = file.size - uploadedBytes;
    //         const estimatedTimeRemaining = remainingBytes / uploadSpeed;

    //         this.updateProgress(fileId, {
    //           fileId,
    //           fileName: file.name,
    //           progress: Math.round(progress),
    //           uploadedBytes,
    //           totalBytes: file.size,
    //           status: 'uploading',
    //           startTime,
    //           estimatedTimeRemaining: Math.round(estimatedTimeRemaining),
    //         });

    //         return part;
    //       });

    //       uploadPromises.push(uploadPromise);

    //       // Control concurrency
    //       if (executingPromises.length >= MAX_CONCURRENT_PARTS) {
    //         await Promise.race(executingPromises);
    //         // Remove completed promises
    //         for (let i = executingPromises.length - 1; i >= 0; i--) {
    //           try {
    //             await Promise.race([executingPromises[i], Promise.resolve()]);
    //             executingPromises.splice(i, 1);
    //           } catch {
    //             // Promise still pending
    //           }
    //         }
    //       }
    //       executingPromises.push(uploadPromise);
    //     }

    //     // Wait for all parts to complete
    //     const uploadedParts = await Promise.all(uploadPromises);
    //     parts.push(...uploadedParts);

    //     // Complete the multipart upload
    //     await this.completeMultipartUpload(presignedResponse.fileId, parts);

    //     this.updateProgress(fileId, {
    //       fileId,
    //       fileName: file.name,
    //       progress: 100,
    //       uploadedBytes: file.size,
    //       totalBytes: file.size,
    //       status: 'completed',
    //       startTime,
    //     });

    //   } catch (error) {
    //     // Abort any remaining uploads
    //     abortController.abort();

    //     this.updateProgress(fileId, {
    //       fileId,
    //       fileName: file.name,
    //       progress: Math.round((uploadedBytes / file.size) * 100),
    //       uploadedBytes,
    //       totalBytes: file.size,
    //       status: 'error',
    //       startTime,
    //       error: error instanceof Error ? error.message : 'Multipart upload failed',
    //     });

    //     throw error;
    //   }
    // }

    /**
     * Cancel an active upload
     */
    cancelUpload(fileId: string): void {
        const abortController = this.activeUploads.get(fileId);
        if (abortController) {
            abortController.abort();
            this.activeUploads.delete(fileId);

            // Update progress to show cancelled status
            this.updateProgress(fileId, {
                fileId,
                fileName: 'Unknown', // We don't have access to fileName here
                progress: 0,
                uploadedBytes: 0,
                totalBytes: 0,
                status: 'error',
                error: 'Upload cancelled by user',
            });
        }
    }

    /**
     * Pause an upload (for multipart uploads)
     */
    pauseUpload(fileId: string): void {
        // Implementation would depend on your specific multipart upload strategy
        console.log(`Pausing upload for file ${fileId}`);
    }

    /**
     * Resume a paused upload
     */
    resumeUpload(fileId: string): void {
        // Implementation would depend on your specific multipart upload strategy
        console.log(`Resuming upload for file ${fileId}`);
    }

    /**
     * Utility methods
     */
    private updateProgress(fileId: string, progress: UploadProgress): void {
        const callback = this.uploadProgressCallbacks.get(fileId);
        if (callback) {
            callback(progress);
        }
    }

    private getFileExtension(fileName: string): string {
        return fileName.substring(fileName.lastIndexOf('.'));
    }

    /**
     * Upload multiple files with progress tracking
     */
    async uploadMultipleFiles(
        files: File[],
        onProgress?: (fileId: string, progress: UploadProgress) => void,
        onAllComplete?: (results: { fileId: string; success: boolean; error?: string }[]) => void,
    ): Promise<void> {
        const results: { fileId: string; success: boolean; error?: string }[] = [];

        const uploadPromises = files.map(async (file) => {
            const fileId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

            try {
                await this.uploadFile(file, (progress) => {
                    if (onProgress) {
                        onProgress(fileId, progress);
                    }
                });

                results.push({ fileId, success: true });
            } catch (error) {
                results.push({
                    fileId,
                    success: false,
                    error: error instanceof Error ? error.message : 'Upload failed',
                });
            }
        });

        await Promise.allSettled(uploadPromises);

        if (onAllComplete) {
            onAllComplete(results);
        }
    }
}

// Export singleton instance
export const uploadService = new UploadService();
