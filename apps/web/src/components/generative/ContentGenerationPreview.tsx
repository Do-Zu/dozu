'use client';

import React from 'react';
import { ContentType, ISseData } from '@/types/generate';
import { IFlashcardWithServer } from '@/app/[locale]/flashcards/components/FlashcardEditor';
import { detectContentType } from '@/hooks/generate/contentTypeDetector';
import { IQuestion } from '@/app/[locale]/question/types/question.type';
import ContentRenderer from './ContentRender';

export interface GeneratedContent {
    type: ContentType;
    data: any;
}

export type TypeDataGenerated = IFlashcardWithServer[] | IQuestion[] | object[] | object | null;

interface ContentGenerationPreviewProps {
    sseData: ISseData | null;
    dataGenerated: TypeDataGenerated;
    setDataGenerated: (data: TypeDataGenerated) => void;
}

const ContentGenerationPreview: React.FC<ContentGenerationPreviewProps> = ({
    sseData,
    dataGenerated,
    setDataGenerated,
}) => {
    const getGeneratedContent = (): GeneratedContent | null => {
        if (!sseData?.data?.data) return null;

        const contentType = detectContentType(sseData);

        if (!contentType) return null;

        return {
            type: contentType,
            data: sseData?.data?.data,
        };
    };

    const generatedContent = getGeneratedContent();

    return (
        <div className="space-y-4">
            {generatedContent && (
                <ContentRenderer
                    content={generatedContent}
                    dataGenerated={dataGenerated}
                    setDataGenerated={setDataGenerated}
                />
            )}
        </div>
    );
};

export default ContentGenerationPreview;
