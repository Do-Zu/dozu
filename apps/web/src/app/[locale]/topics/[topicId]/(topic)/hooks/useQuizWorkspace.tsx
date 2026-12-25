'use client';

import { Dispatch, SetStateAction, useState } from 'react';
import { IQuestion } from '@/app/[locale]/question/types/question.type';

export interface QuizWorkspaceState {
    generatedQuestionsForEdit: IQuestion[] | null;
    setGeneratedQuestionsForEdit: Dispatch<SetStateAction<IQuestion[] | null>>;
}

export default function useQuizWorkspaceState(): QuizWorkspaceState {
    const [generatedQuestionsForEdit, setGeneratedQuestionsForEdit] = useState<IQuestion[] | null>(null);

    return {
        generatedQuestionsForEdit,
        setGeneratedQuestionsForEdit,
    };
}
