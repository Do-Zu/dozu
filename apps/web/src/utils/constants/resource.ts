export const RESOURCE_CONTENT_TYPE = {
    FILE: 'file',
    YOUTUBE: 'youtube',
    WEBSITE: 'website',
    TEXT: 'text',
    MEDIA: 'media',
} as const;

export const IMPORT_METHOD = {
    FILE: 'file',
    TEXT: 'text',
} as const;

export type ImportMethod = (typeof IMPORT_METHOD)[keyof typeof IMPORT_METHOD];

export const METHOD_LEARNING = {
    FLASHCARD: 'flashcard',
    QUIZ: 'quiz',
    MINDMAP: 'mindmap',
} as const;
