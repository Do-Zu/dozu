import topicService from '@/services/topic/topic.service';
import { IMPORT_METHOD, RESOURCE_CONTENT_TYPE } from '../constants/resource';
import { useActionStore } from '../context/ActionContext';
import { getFileNameWithoutExtension } from '../helper/helper';
import useToastManager from './useToastManager';
import { truncate } from '@/utils';
import uploadService from '@/services/upload';
import mediaTranscriptionService from '@/app/[locale]/topics/[topicId]/(topic)/service/mediaTranscription.service';
import { MediaResourceMetadata } from '../types/resource.type';
import { resourceService } from '../services/contentCreation.service';
import { useCallback, useState } from 'react';
import {
    ALLOWED_AUDIO_TYPES,
    ALLOWED_MEDIA_TYPES,
    MAX_MEDIA_SIZE_MB,
    validateFileSize,
    validateMediaFile,
    validateMediaType,
} from '../constants/validate';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { isDesktopBuild } from '@/configs/desktopRuntime';

export default function useUploadMediaFile() {
    const t = useTranslations('generate.fileTab');
    const toastManager = useToastManager();

    const [isDragging, setIsDragging] = useState(false);

    const { setShowMedia: setIsOpen, setProcessingType, redirectTopicWorkspace } = useActionStore((state) => state);

    function validateAudioFile(audioFile: File) {
        const supportedType = validateMediaType(audioFile, 'audio')
            || (isDesktopBuild && audioFile.name.toLowerCase().endsWith('.webm') && audioFile.type === 'audio/webm');
        const validated = supportedType && validateFileSize(audioFile, { isMedia: true });
        if (!validated) {
            toast(
                t('validations.fileRejected', {
                    types: ALLOWED_AUDIO_TYPES.join(', '),
                    size: MAX_MEDIA_SIZE_MB,
                }),
            );
        }
        return validated;
    }

    function validateFile(file: File) {
        const validated = validateMediaFile(file) && validateFileSize(file, { isMedia: true });
        if (!validated) {
            toast(
                t('validations.fileRejected', {
                    types: ALLOWED_MEDIA_TYPES.join(', '),
                    size: MAX_MEDIA_SIZE_MB,
                }),
            );
        }
        return validated;
    }

    const handleProcessingContent = async (file: File) => {
        try {
            setProcessingType(IMPORT_METHOD.MEDIA);
            const fileName = getFileNameWithoutExtension(file.name);

            // step 1: create new topic using name from selected file
            toastManager.showProgress('Creating topic workspace...');
            const topic = await topicService.createTopic({ name: fileName, description: '' });

            const { topicId } = topic;

            const uploadToastId = toastManager.showProgress(`Starting Upload ${truncate(fileName, 50)}...`);

            setIsOpen(false);

            // step 2: upload file
            const fileUploadResult = await uploadService.uploadFile(file, ({ progress }) => {
                toastManager.updateProgress(uploadToastId, `Uploading ${truncate(fileName, 50)}... ${progress}%`);
            });

            toastManager.showProgress('Adding content to workspace...');

            // step 3: get transcript segments
            const transcriptSegments = isDesktopBuild
                ? []
                : await mediaTranscriptionService.getTranscripSegmentsFromMediaFile({ file });

            // step 4: insert input set
            const payload: MediaResourceMetadata = { ...fileUploadResult, content: transcriptSegments };

            await resourceService.insertContentTopic({
                contentType: RESOURCE_CONTENT_TYPE.MEDIA,
                payload,
                topicId,
            });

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

    const processFiles = useCallback(
        async (fileList: File[]) => {
            const file = fileList[0];

            if (!validateFile(file)) {
                return;
            }

            await handleProcessingContent(file);
        },
        [t, handleProcessingContent],
    );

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

    return {
        validateAudioFile,
        isDragging,
        handleProcessingContent,
        processFiles,
        handleDragOver,
        handleDragEnter,
        handleDragLeave,
        handleFileChange,
        handleDrop,
    };
}
