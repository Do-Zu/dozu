'use client';

import React, { Dispatch, SetStateAction, useState } from 'react';
import FlashcardEditor, { IFlashcardWithServer } from '@/app/[locale]/flashcards/components/FlashcardEditor';
import { GeneratedContent, TypeDataGenerated } from '@/components/generative/ContentGenerationPreview';
import QuestionEditor from '@/app/[locale]/question/components/QuestionEditor';
import { IQuestion } from '@/app/[locale]/question/types/question.type';
import { CONTENT_TYPE_GENERATE } from '@/types/generate';
import GenerateMindmapCard from '@/app/[locale]/mindmap/components/GenerateMindmapCard';

interface ContentRenderProps {
    content: GeneratedContent;
    dataGenerated: TypeDataGenerated;
    setDataGenerated: (dataGenerated: TypeDataGenerated) => void;
}

const ContentRender: React.FC<ContentRenderProps> = ({ content, dataGenerated, setDataGenerated }) => {
    const renderContent = () => {
        switch (content.type) {
            case CONTENT_TYPE_GENERATE.FLASH_CARD:
                return (
                    <FlashcardRenderer
                        flashcards={dataGenerated as IFlashcardWithServer[]}
                        setFlashcards={setDataGenerated}
                    />
                );
            case CONTENT_TYPE_GENERATE.QUIZ:
                return <QuestionRenderer questions={dataGenerated as IQuestion[]} setQuestions={setDataGenerated} />;
            case CONTENT_TYPE_GENERATE.MIND_MAP:
                return <MindmapRenderer data={content.data} setDataGenerated={setDataGenerated} />;
            default:
                return <div className="p-4 text-center text-muted-foreground">Unsupported content type: {content.type}</div>;
        }
    };

    return <div className="w-full">{renderContent()}</div>;
};

// Individual content type renderers
interface FlashcardRendererProps {
    flashcards: IFlashcardWithServer[] | null;
    setFlashcards: Dispatch<SetStateAction<IFlashcardWithServer[] | null>>;
}

const FlashcardRenderer: React.FC<FlashcardRendererProps> = ({ flashcards, setFlashcards }) => {
    if (!flashcards) {
        return <div className="p-4 text-center text-muted-foreground">No flashcards generated</div>;
    }

    return (
        <FlashcardEditor
            flashcards={flashcards}
            setFlashcards={setFlashcards}
            shouldShowBackButton={false}
            shouldShowSaveButton={false}
        />
    );
};

interface QuestionRendererProps {
    questions: IQuestion[] | null;
    setQuestions: (questions: IQuestion[] | null) => void;
}

const QuestionRenderer: React.FC<QuestionRendererProps> = ({ questions, setQuestions }) => {
    if (!questions) {
        return <div className="p-4 text-center text-muted-foreground">No quiz questions generated</div>;
    }

    return (
        <QuestionEditor
            questions={questions}
            setQuestions={setQuestions}
            shouldShowBackButton={false}
            shouldShowSaveButton={false}
        />
    );
};

interface MindmapRendererProps {
    //TODO: Define the structure of mindmap data (don't use any type)
    data: any;
    setDataGenerated: (data: any) => void;
    //original is object[] but mindmapData is object so it doesn't work, changing requires changing useContentGeneration hook
    // and that's too hard - DuyND
}

const MindmapRenderer: React.FC<MindmapRendererProps> = ({ data, setDataGenerated }) => {
    const [topicName, setTopicName] = useState<string>('');

    return (
        <div className="p-4 border rounded-lg">
            <GenerateMindmapCard
                mindmapData={data}
                topicName={topicName}
                setTopicName={setTopicName}
                setDataGenerated={setDataGenerated}
            />
        </div>
    );
};

export default ContentRender;
