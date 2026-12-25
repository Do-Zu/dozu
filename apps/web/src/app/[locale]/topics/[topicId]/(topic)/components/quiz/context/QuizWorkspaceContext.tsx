'use client';

import { createContext, ReactNode, useContext } from 'react';
import useQuizWorkspaceState, { QuizWorkspaceState } from '../../../hooks/useQuizWorkspace';

type QuizWorkspaceValue = QuizWorkspaceState & {
    /** The question editor has saved. */
    onQuestionsSaved?: () => void;
};

const QuizWorkspaceContext = createContext<QuizWorkspaceValue | null>(null);

interface IProps {
    children: ReactNode;
    onQuestionsSaved?: () => void;
}

export function QuizWorkspaceProvider({ children, onQuestionsSaved }: IProps) {
    const value = { ...useQuizWorkspaceState(), onQuestionsSaved };
    return <QuizWorkspaceContext.Provider value={value}>{children}</QuizWorkspaceContext.Provider>;
}

export function useQuizWorkspace() {
    const ctx = useContext(QuizWorkspaceContext);
    if (!ctx) {
        throw new Error('useQuizWorkspace must be used inside <QuizWorkspaceProvider>');
    }
    return ctx;
}

//Hook can be used even without provider, just return null
export function useOptionalQuizWorkspace() {
    return useContext(QuizWorkspaceContext); // QuizWorkspaceValue | null
}
