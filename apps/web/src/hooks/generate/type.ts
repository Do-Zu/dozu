import { NodesData } from '@/app/[locale]/topics/[topicId]/(topic)/types/generate.type';
import { IMindmapGenerateOptions } from '@/types/mindmap/mindmap.type';

export interface ICommonGenerateOptions {
    numberOfItem: number;
    difficulty: string;
    focus: string;
    listType: string[];
}

/** The Provider connection and model the Learner chose for one request; leave out to use their default. */
export interface IGenerateModelChoice {
    connectionId: string;
    modelId: string;
}

/** What `POST /generate/v4/stream` reads from `options`. Each part is read by the types that use it. */
export interface IGenerateOptions {
    model?: IGenerateModelChoice;
    commonGenerateOptions?: ICommonGenerateOptions;
    nodesData?: NodesData;
    mindmapGenerateOptions?: IMindmapGenerateOptions;
    feynmanReviewOptions?: { questions: string[]; lessonText: string };
}

export interface IGenerateRequest {
    content: string;
    method: string;
    type: string;
    options?: IGenerateOptions;
}

interface ValidateDataSuccess<TRes> {
    ok: true;
    data: TRes;
}

interface ValidateDataError<TRes> {
    ok: false;
    error: unknown;
    data?: TRes;
}

export type ValidateGeneratedDataResult<TRes> = ValidateDataSuccess<TRes> | ValidateDataError<TRes>;
export type ValidateGeneratedDataFn<TRes> = (data: TRes) => ValidateGeneratedDataResult<TRes>;
