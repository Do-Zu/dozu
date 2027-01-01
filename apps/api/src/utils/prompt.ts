import { createCustomMindmapPrompt } from './prompt/mindmap.prompt';
import { createFeynmanEvaluationPrompt, createFeynmanPromptGenerateQuestion } from './prompt/feynman.prompt';
import { createFlashcardForMultiNodesPrompt, createFlashcardPrompt } from './prompt/flashcard.prompt';
import { createQuizPrompt } from './prompt/quiz.prompt';
import { IGenerateOptions } from '@/dtos/generate/models/GenerateContentRequestInterface';
import summaryPrompt from './prompt/summary.prompt';

export const DEFAULT_MAX_ITEM_GEN = 40;
const PROMPT_SUMMARY_CONTENT = `Create a summary of the following content.
- Focus on essential concepts and key points only
- Aim for the smallest effective set, not exceeding 5 sentences
- Response follow language of the content
- Output should be in only one string
`;

export type TYPE_PROMPT =
    | 'FLASH_CARD'
    | 'MULTIPLE_CHOICE'
    | 'TRUE_FALSE'
    | 'FILL_BANK'
    | 'MIND_MAP'
    | 'QUIZ'
    | 'FEYNMAN_QUESTION'
    | 'FEYNMAN_REVIEW'
    | 'SHORT_SUMMARY'
    | 'MULTI_NODE_FLASHCARD'
    | 'LESSON_CHAT'
    /** The whiteboard (docs/lesson-whiteboard.md). The answer is streamed text with marks, so it has no format. */
    | 'WHITEBOARD_BOARD'
    | 'WHITEBOARD_ANSWER'
    | 'WHITEBOARD_ANSWER_CHECK'
    | 'WHITEBOARD_OBJECTION'
    | 'WHITEBOARD_EXPLANATION'
    /** An explanation told step by step: streamed text of JSON objects, read and checked by the Local Service, so it has no format here. */
    | 'WHITEBOARD_EXPLAIN';

/** The generation type a request names (`flashcard`, `mind map`...) to the type the prompts and schemas know. */
const PROMPT_TYPE_BY_REQUEST_TYPE: Record<string, TYPE_PROMPT> = {
    flashcard: 'FLASH_CARD',
    quiz: 'QUIZ',
    mindmap: 'MIND_MAP',
    feynman_review: 'FEYNMAN_REVIEW',
    feynman_question: 'FEYNMAN_QUESTION',
    short_summary: 'SHORT_SUMMARY',
    multi_node_flashcard: 'MULTI_NODE_FLASHCARD',
};

/** Maps the `type` of a generate request (any case) to its TYPE_PROMPT; `undefined` when it names none. */
export const promptTypeFor = (requestType: unknown): TYPE_PROMPT | undefined =>
    typeof requestType === 'string' ? PROMPT_TYPE_BY_REQUEST_TYPE[requestType.toLowerCase()] : undefined;

const generatePromptText = (content: string, type: TYPE_PROMPT, options?: IGenerateOptions): string => {
    switch (type) {
        case 'FLASH_CARD':
            return createFlashcardPrompt(content, options?.commonGenerateOptions);
        case 'QUIZ':
            return createQuizPrompt(content, options?.commonGenerateOptions);
        case 'MIND_MAP':
            return createCustomMindmapPrompt(content, undefined, options?.mindmapGenerateOptions ?? {});
        case 'FEYNMAN_QUESTION':
            return createFeynmanPromptGenerateQuestion(content);
        case 'FEYNMAN_REVIEW': {
            // `content` is the Learner's explanation alone: what they were asked and the lesson are their own fields
            const { questions, lessonText } = options?.feynmanReviewOptions ?? {};
            return createFeynmanEvaluationPrompt(content, undefined, typeof lessonText === 'string' ? lessonText : '', {
                questions: Array.isArray(questions) ? questions.filter(question => typeof question === 'string') : [],
                // the whole lesson: a cut one would have no support for what its later parts say
                contentTruncateLength: Number.POSITIVE_INFINITY,
            });
        }
        case 'SHORT_SUMMARY':
            return summaryPrompt.createShortSummaryPrompt(content);
        case 'MULTI_NODE_FLASHCARD':
            return createFlashcardForMultiNodesPrompt(content, options);
        default:
            return `${PROMPT_SUMMARY_CONTENT} 
                Content: ${content}`;
    }
};

/**
 * Converts a JSON string (like those from API responses) into a proper JavaScript array
 *
 * @param jsonString - The JSON string to parse
 * @returns An array of quiz questions/flashcards
 */
function convertJsonToArray(jsonString: string): any[] {
    // Remove code block markers if present
    const cleanedString = jsonString
        .replace(/^```json\n/, '')
        .replace(/\n```$/, '')
        .trim();

    try {
        // Try to parse the cleaned string
        return JSON.parse(cleanedString);
    } catch (error) {
        console.error('Error parsing JSON string:', error);

        // If direct parsing fails, try to extract array portion
        try {
            const arrayMatch = cleanedString.match(/\[\s*{[\s\S]*}\s*\]/);
            if (arrayMatch && arrayMatch[0]) {
                return JSON.parse(arrayMatch[0]);
            }
        } catch (innerError) {
            console.error('Failed to extract array from string:', innerError);
        }

        // Return empty array if all parsing attempts fail
        return [];
    }
}

export { generatePromptText, convertJsonToArray };
