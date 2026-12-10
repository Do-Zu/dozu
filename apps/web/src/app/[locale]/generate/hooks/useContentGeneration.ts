import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { toast } from '@/hooks/use-toast';

import { ISseData, IFlashcardsFromSSE, CONTENT_TYPE_GENERATE, IQuestionsFromSSERaw } from '../types';
import { handleConvertToFlashcardsEdited } from '../../flashcards/components/FlashcardEditor';
import { handleConvertToQuestionsEdited } from '../../question/utils/handleConvertToQuestionsEdited';
import { detectContentType } from '../utils/contentTypeDetector';
import { ContentType, TypeDataGenerated } from '../components/ContentGenerationPreview';
import { ContentCreationService } from '../services/contentCreation.service';
import { resetImportDialog, startUploading, stopUploading } from '../stores/features/importDialogSlice';
import { useCardImportDispatch, useCardImportSelector } from './useReduxStore';
import { ROUTES } from '@/utils/constants/routes';
import { ICreateTopicPayload } from '@/services/topic/topic.service';
import { countWords, isEmpty, isNilOrEmpty, isNullOrEmpty, safeDestructure, toNumber } from '@/utils';
import { EXTRACTION_TAB, IMPORT_METHOD, RESOURCE_CONTENT_TYPE, ResourceContentType } from '../constants/resource';
import { uploadService } from '@/services/upload/upload.service';
import { YoutubeResourcePayload, WebsiteResourcePayload, TextResourcePayload } from '../types/content.type';

export interface UseContentGenerationProps {
    sseData: ISseData | null;
    sseStatus: string;
}

export interface UseContentGenerationReturn {
    contentType: ContentType | null;
    dataGenerated: TypeDataGenerated;
    //TODO: Extend this to handle other content types
    setDataGenerated: (data: TypeDataGenerated) => void;
    isContentReady: boolean;
    isTopicModalOpen: boolean;
    setIsTopicModalOpen: (open: boolean) => void;
    handleOnClickSave: (topic: ICreateTopicPayload) => Promise<void>;
}

export const useContentGeneration = ({ sseData, sseStatus }: UseContentGenerationProps): UseContentGenerationReturn => {
    const [dataGenerated, setDataGenerated] = useState<TypeDataGenerated>(null);
    const [isTopicModalOpen, setIsTopicModalOpen] = useState<boolean>(false);

    const {
        textContent,
        extractedContent,
        activeTab,
        inputUrl,
        contentType: contentTypeResourceImport,
        videoInfo,
    } = useCardImportSelector((state) => safeDestructure(state.contentExtraction));

    const { importMethod, files: filesImport } = safeDestructure(useCardImportSelector((state) => state.importDialog));

    const router = useRouter();
    const dispatch = useCardImportDispatch();

    const tCommon = useTranslations('common');

    const contentType = detectContentType(sseData);
    const isContentReady = Boolean(sseData?.data?.data) && sseStatus === 'completed';

    const handleParseData = (data: object[] | null): object[] => {
        if (!data || data.length === 0) {
            return [];
        }

        if (contentType === CONTENT_TYPE_GENERATE.FLASH_CARD) {
            return handleConvertToFlashcardsEdited({
                type: 'generative',
                flashcardsProp: data as IFlashcardsFromSSE,
            });
        } else if (contentType === CONTENT_TYPE_GENERATE.QUIZ) {
            return handleConvertToQuestionsEdited({
                type: 'generative',
                questionsProp: data as IQuestionsFromSSERaw,
            });
        } else if (contentType === CONTENT_TYPE_GENERATE.MIND_MAP) {
            return data;
        }

        //TODO: Add parsing logic for other content types
        // For now, return empty array for unsupported types
        return [];
    };

    const handleRedirectAfterGenerateSuccess = (topicId: string | number | undefined) => {
        if (!topicId) {
            router.replace(ROUTES.LANDING);
            return;
        }

        router.push(
            ROUTES.TOPIC_WORKSPACE({
                topicId: toNumber(topicId),
                tab: contentType,
            }),
        );
    };

    const handleInsertResourceContent = async (topicId: string | number | undefined): Promise<boolean> => {
        try {
            if (isNilOrEmpty(topicId as string)) {
                toast({
                    description: tCommon('labels.noContent'),
                });
                return false;
            }

            let contentTypeResource: ResourceContentType | null = null;

            switch (importMethod) {
                case IMPORT_METHOD.FILE:
                    contentTypeResource = RESOURCE_CONTENT_TYPE.FILE;
                    break;
                case IMPORT_METHOD.TEXT: {
                    const resolvedContentType =
                        activeTab === EXTRACTION_TAB.URL ? contentTypeResourceImport : RESOURCE_CONTENT_TYPE.TEXT;
                    contentTypeResource = resolvedContentType ?? null;
                    break;
                }
                case IMPORT_METHOD.MEDIA:
                    // Upcoming import method support can plug in here
                    break;
                default:
                    contentTypeResource = null;
                    break;
            }

            if (!contentTypeResource) {
                return false;
            }

            switch (contentTypeResource) {
                case RESOURCE_CONTENT_TYPE.FILE:
                    if (isEmpty(filesImport)) {
                        throw new Error('No files to upload');
                    }

                    const file = filesImport[0];

                    const fileInfo = await uploadService.uploadFile(file);

                    if (isNilOrEmpty(fileInfo)) {
                        throw new Error('File upload failed');
                    }

                    await ContentCreationService.insertContentTopic({
                        topicId: topicId!,
                        contentType: RESOURCE_CONTENT_TYPE.FILE,
                        payload: {
                            ...fileInfo,
                        },
                    });

                    break;
                case RESOURCE_CONTENT_TYPE.YOUTUBE: {
                    const youtubePayload: YoutubeResourcePayload = {
                        url: inputUrl,
                        videoInfo,
                        lengthContent: extractedContent.length,
                        content: extractedContent || null,
                        wordCount: countWords(extractedContent),
                    };
                    await ContentCreationService.insertContentTopic({
                        topicId: topicId!,
                        contentType: RESOURCE_CONTENT_TYPE.YOUTUBE,
                        payload: youtubePayload,
                    });
                    break;
                }
                case RESOURCE_CONTENT_TYPE.WEBSITE: {
                    const websitePayload: WebsiteResourcePayload = {
                        url: inputUrl,
                        content: extractedContent,
                    };
                    await ContentCreationService.insertContentTopic({
                        topicId: topicId!,
                        contentType: RESOURCE_CONTENT_TYPE.WEBSITE,
                        payload: websitePayload,
                    });
                    break;
                }
                case RESOURCE_CONTENT_TYPE.TEXT: {
                    const textPayload: TextResourcePayload = {
                        content: textContent,
                    };
                    await ContentCreationService.insertContentTopic({
                        topicId: topicId!,
                        contentType: RESOURCE_CONTENT_TYPE.TEXT,
                        payload: textPayload,
                    });
                    break;
                }
                default:
                    return false;
            }

            return true;
        } catch (error) {
            toast({
                description: tCommon('messages.createError'),
            });
            return false;
        }
    };

    const handleOnClickSave = async (topic: ICreateTopicPayload) => {
        try {
            const contentData = dataGenerated;

            if (!contentData) {
                toast({
                    description: tCommon('labels.noContent'),
                });
                return;
            }

            dispatch(startUploading());

            const result = await ContentCreationService.createContent({
                topic,
                contentType,
                contentData,
            });

            if (!result.success) {
                toast({
                    description: result?.error || tCommon('messages.createError'),
                    variant: 'destructive',
                });
                return;
            }
            toast({
                description: 'Content Topic Saved',
            });

            const topicId = result?.topicId;

            // Save original resource for reuse
            const attached = await handleInsertResourceContent(topicId);

            if (attached) {
                toast({
                    description: 'Your content has been attached to the new topic.',
                });
            }

            // Reset state and go to the new topic
            dispatch(resetImportDialog());
            handleRedirectAfterGenerateSuccess(result?.topicId);
        } catch (error) {
            toast({
                description: tCommon('messages.createError'),
                variant: 'destructive',
            });
        } finally {
            dispatch(stopUploading());
        }
    };

    // Process SSE data when it changes
    useEffect(() => {
        if (sseData && sseStatus === 'completed') {
            if (!sseData?.data?.data) {
                setDataGenerated(null);
            } else {
                const parsedData = handleParseData(sseData.data.data);
                setDataGenerated(parsedData);
            }
        }
    }, [sseData, sseStatus, contentType]);

    return {
        contentType,
        dataGenerated,
        setDataGenerated,
        isContentReady,
        isTopicModalOpen,
        setIsTopicModalOpen,
        handleOnClickSave,
    };
};
