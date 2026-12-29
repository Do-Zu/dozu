'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import TopicWorkspace from './components/workspace/TopicWorkspace';
import { TopicWorkspaceProvider } from './context/TopicWorkspaceContext';
import { LessonChatProvider } from './context/LessonChatContext';
import { LessonBoardProvider } from './context/LessonBoardContext';
import { withAuth } from '@/hoc/withAuth';
import { MindMapProvider } from '@/app/[locale]/mindmap/context/MindMapContext';

const TopicPage = () => {
    const params = useParams();

    const isValidId =
        typeof params.topicId === 'string' && !isNaN(Number(params.topicId)) && Number(params.topicId) > 0;

    if (!isValidId) {
        return <div className="p-8">Invalid topicId, please try again.</div>;
    }

    const topicId = Number(params.topicId);

    return (
        <MindMapProvider>
            <TopicWorkspaceProvider topicIdInit={topicId}>
                <LessonChatProvider key={topicId} topicId={topicId}>
                    <LessonBoardProvider key={topicId} topicId={topicId}>
                        <TopicWorkspace />
                    </LessonBoardProvider>
                </LessonChatProvider>
            </TopicWorkspaceProvider>
        </MindMapProvider>
    );
};

export default withAuth(TopicPage);
