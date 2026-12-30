'use client';

import React, { useCallback, useState } from 'react';
import { useActionStore } from './context/ActionContext';
import { useTranslations } from 'next-intl';
import uploadService from '@/services/upload';
import { resourceService } from './services/contentCreation.service';
import { Modal } from '@/components/modal/Modal';

import {
    ALLOWED_FILE_TYPES,
    MAX_FILE_SIZE_MB,
    validateFileSize,
    validateFileType,
} from './constants/validate';

import { truncate } from '@/utils';
import { getFileNameWithoutExtension } from './helper/helper';
import { RESOURCE_CONTENT_TYPE, IMPORT_METHOD } from './constants/resource';
import { UploadCloud } from 'lucide-react';
import LoadingOverlay from '@/components/loading/LoadingOverLay';

import { toast } from 'sonner';
import useToastManager from './hooks/useToastManager';

export const UploadModal: React.FC = () => {
    const t = useTranslations('generate.fileTab');

    const {
        showUpload: isOpen,
        setShowUpload: setIsOpen,
        isProcessing,
        setProcessingType,
        redirectTopicWorkspace,
    } = useActionStore((state) => state);

    const [isDragging, setIsDragging] = useState(false);

    const toastManager = useToastManager();

    const handleProcessingContent = async (file: File) => {
        try {
            setProcessingType(IMPORT_METHOD.FILE);

            const fileName = getFileNameWithoutExtension(file.name);

            toastManager.showProgress('Creating topic workspace...');

            const { topicId } = await resourceService.createTopicWith(
                { name: fileName, description: '' },
                async (topicId) => {
                    const uploadToastId = toastManager.showProgress(`Starting Upload ${truncate(fileName, 50)}...`);

                    setIsOpen(false);

                    const fileUploadResult = await uploadService.uploadFile(file, ({ progress }) => {
                        toastManager.updateProgress(
                            uploadToastId,
                            `Uploading ${truncate(fileName, 50)}... ${progress}%`,
                        );
                    });

                    toastManager.showProgress('Adding content to workspace...');

                    await resourceService.insertContentTopic({
                        contentType: RESOURCE_CONTENT_TYPE.FILE,
                        payload: fileUploadResult,
                        topicId,
                    });
                },
            );

            toastManager.dismissAll();
            toastManager.showSuccess('Ready! Redirecting to workspace...');

            redirectTopicWorkspace(topicId);
        } catch {
            toastManager.dismissAll();
            toastManager.showError('Processing failed. Please try again.');
        } finally {
            setProcessingType(null);
        }
    };

    const processFiles = useCallback(async (fileList: File[]) => {
        // Only process the first file if multiple files are somehow provided
        const file = fileList[0];

        if (!validateFileType(file) || !validateFileSize(file)) {
            toast(
                t('validations.fileRejected', {
                    types: ALLOWED_FILE_TYPES.join(', '),
                    size: MAX_FILE_SIZE_MB,
                }),
            );

            return;
        }

        await handleProcessingContent(file);
    }, []);

    const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
    }, []);

    const handleDragEnter = useCallback((e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
    }, []);

    const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
    }, []);

    const handleFileChange = useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => {
            if (e.target.files && e.target.files.length > 0) {
                const selectedFiles = Array.from(e.target.files);
                processFiles(selectedFiles);
            }
        },
        [processFiles],
    );

    const handleDrop = useCallback(
        (e: React.DragEvent<HTMLDivElement>) => {
            e.preventDefault();
            e.stopPropagation();

            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                const droppedFiles = Array.from(e.dataTransfer.files);
                processFiles(droppedFiles);
            }
        },
        [processFiles],
    );

    return (
        <Modal
            isOpen={isOpen}
            setIsOpen={setIsOpen}
            body={
                <div
                    className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-3xl p-8 transition-colors hover:opacity-70 ${
                        isDragging ? 'border-primary bg-primary/5' : 'border-muted-foreground/25'
                    }`}
                    onDragOver={handleDragOver}
                    onDragEnter={handleDragEnter}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onClick={() => document.getElementById('file-upload')?.click()}
                >
                    {isProcessing() && <LoadingOverlay />}

                    <div className="mb-4 rounded-full bg-muted p-4">
                        <UploadCloud className="size-8 text-muted-foreground" />
                    </div>
                    <p className="mb-1 text-center text-sm font-medium">Click to upload or drag and drop</p>
                    <p className="mb-4 text-center text-xs text-muted-foreground">PDF</p>

                    <input
                        id="file-upload"
                        type="file"
                        className="hidden"
                        onChange={handleFileChange}
                        accept={ALLOWED_FILE_TYPES.join(',')}
                    />
                </div>
            }
        />
    );
};
