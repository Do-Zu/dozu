import { ICommonGenerateOptions } from '@/hooks/generate/type';
import React, { createContext, useContext, useState, ReactNode } from 'react';

interface IGenerateContext {
    options: ICommonGenerateOptions;
    setOptions: (options: ICommonGenerateOptions) => void;
    updateOption: <K extends keyof ICommonGenerateOptions>(key: K, value: ICommonGenerateOptions[K]) => void;
}

const GenerateContext = createContext<IGenerateContext | undefined>(undefined);

/** What a generation uses until the Learner changes it in "customize". */
export const DEFAULT_GENERATE_OPTIONS: ICommonGenerateOptions = {
    numberOfItem: 20,
    difficulty: 'Medium',
    focus: '',
    listType: ['Multiple Choice', 'Free Response', 'True or False', 'Fill in the blank'],
};

export const GenerateProvider = ({ children }: { children: ReactNode }) => {
    const [options, setOptions] = useState<ICommonGenerateOptions>(DEFAULT_GENERATE_OPTIONS);

    const updateOption = <K extends keyof ICommonGenerateOptions>(key: K, value: ICommonGenerateOptions[K]) => {
        setOptions((prev) => ({ ...prev, [key]: value }));
    };

    return (
        <GenerateContext.Provider value={{ options, setOptions, updateOption }}>{children}</GenerateContext.Provider>
    );
};

export const useGenerateContext = () => {
    const context = useContext(GenerateContext);
    if (!context) {
        throw new Error('useGenerateContext must be used within a GenerateProvider');
    }
    return context;
};
