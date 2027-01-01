/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */

import { IColorTheme, IMindmapType } from "@/types/mindmap/mindmap.type";

/* eslint-disable */
export type GenerateContentRequestInterface = {
    /**
     * The content to generate flashcards or quizzes from.
     */
    content: string;
    /**
     * The type of content to generate (e.g., 'flashcard', 'quiz').
     */
    type: string;
    /**
     * Optional method parameter for specifying generation behavior.
     */
    method?: string;

    /**
     *
     */
    options?: IGenerateOptions;

    /**
     *
     */
    inputSetId?: number | string;
};

export interface IConfigParamLLM {
    temperature: number;
    max_tokens: number;
    top_p: number;
}

export interface IGenerateOptions {
    /** The model the Learner chose for this request. Leave out to use their default. */
    model?: { connectionId: string; modelId: string };
    commonGenerateOptions?: ICommonGenerateOptions;
    nodesData?: NodesData;
    mindmapGenerateOptions?: IMindmapGenerateOptions;
    feynmanReviewOptions?: IFeynmanReviewOptions;
}

/** What a Feynman review is checked against. `content` holds only the Learner's own explanation. */
export interface IFeynmanReviewOptions {
    questions?: string[];
    lessonText?: string;
}

export interface ICommonGenerateOptions {
    numberOfItem: number;
    difficulty: string;
    focus: string;
    listType: string[];
}

export type NodesData = {
    nodeId: string;
    label: string;
    description?: string;
    startSection: string;
    endSection: string;
}[];

export interface IMindmapGenerateOptions {
    type?: IMindmapType;
    colorTheme?: IColorTheme | null;
    instruction?: string;
}
