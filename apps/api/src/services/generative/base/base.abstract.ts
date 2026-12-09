import { llmClient, type LlmClient } from '@/ai';
import { GenerateContentRequestInterface, GenerateContentResponseInterface } from '@/dtos/generate';

/**
 * Configuration options for content generation
 */
export interface GenerationOptions {
    /** The model to use for generation (defaults to service's configured model) */
    model?: string;
    /** Controls randomness: 0 is deterministic, higher values increase randomness */
    temperature?: number;
    /** Maximum number of tokens to generate */
    maxTokens?: number;
    /** Nucleus sampling parameter */
    topP?: number;
    /** Format for the response */
    responseFormat?: 'text' | 'json_schema' | 'json_object';
}

/**
 * Base interface for all generative services
 */
export interface IGenerativeService {
    // Reserved for common interface methods
    // getNameModel: () => string;
    // isAvailableModel: () => Promise<boolean>;
}

/**
 * Interface for text generation services
 */
export interface ITextFormatGenerateService extends IGenerativeService {
    /**
     * Generate content as a string
     * @param prompt The prompt to generate from
     * @param options Optional generation parameters
     * @returns The generated content
     */
    generateContent(prompt: string, options?: GenerationOptions): Promise<string>;

    /**
     * Generate content as a stream
     * @param prompt The prompt to generate from
     * @param options Optional generation parameters
     * @returns Stream of generated content
     */
    generateContentStream(prompt: string, options?: GenerationOptions): Promise<unknown>;
}

/**
 * Interface for file-based generation services
 */

/**
 * Abstract base class for all generative services. The LlmClient is the only way to reach a Provider (ADR 0003);
 * which Provider and model answer is decided there, not here.
 */
export abstract class BaseGenerativeService implements IGenerativeService {
    protected readonly llm: LlmClient;

    constructor(llm: LlmClient = llmClient) {
        this.llm = llm;
    }

    /**
     * Register a content generation request
     * This method initiates the generation process and returns a job identifier
     *
     * @param requestData The request data containing content to process
     * @returns Response with job tracking information
     */
    public abstract registerGenerateContentByLLM(
        requestData: GenerateContentRequestInterface
    ): Promise<GenerateContentResponseInterface>;

    /**
     * Process content generation in the background
     * This method handles the actual generation process once a job is started
     *
     * @param content The content to generate from
     * @returns The generated content in the appropriate format
     */
    protected abstract generateContentByLLMBackGround(content: string): Promise<unknown>;
}
