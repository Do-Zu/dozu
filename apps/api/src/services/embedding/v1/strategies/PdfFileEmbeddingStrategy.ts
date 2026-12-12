import { BadRequest } from '@/core/error';
import { BaseEmbeddingStrategy } from '../BaseEmbeddingStrategy';
import { NewEmbedding } from '@/repositories/embedding/embedding.repo';
import { EmbeddingInputType, EmbeddingResult, EnumEmbeddingInput, EmbeddingInputRequest } from '../embedding.type';
import { compareIgnoreCapitalization, isNilOrEmpty } from '@/utils/common';
import { localFileStore } from '@/services/uploads/files/localFileStore.service';
import { extractPdfText } from '@/services/pdf/pdfText.service';
import { EnumContentSegmentType } from '@/models';
import { UploadFileResponse as FileMetaDataInput } from '@/services/inputSet/types/inputSet.type';
import logger from '@/utils/logger';

export interface PdfPageToEmbed {
    pageNumber: number;
    text: string;
    charCount: number;
}

/**
 * The pages worth embedding, with their text cleaned as the Python service did (`_clean_text`): runs of newlines and
 * of spaces collapsed, ends trimmed, empty pages left out. Each page is then cut into passages of at most 128 tokens,
 * one vector each; no passage spans two pages, so every vector has one page number.
 */
export function pdfPagesToEmbed(pages: string[]): PdfPageToEmbed[] {
    return pages.flatMap((raw, index) => {
        const text = (raw ?? '').replace(/\n+/g, '\n').replace(/ +/g, ' ').trim();
        return text ? [{ pageNumber: index + 1, text, charCount: [...text].length }] : [];
    });
}

export class PdfFileEmbeddingService extends BaseEmbeddingStrategy {
    public canHandle(type: EmbeddingInputType): boolean {
        return compareIgnoreCapitalization(type, EnumEmbeddingInput.FILE);
    }

    public async process(payload: EmbeddingInputRequest): Promise<EmbeddingResult> {
        const { type, metadata, topicId } = payload;

        if (!metadata) {
            throw new BadRequest('Missing file metadata!');
        }

        const { fileKey } = metadata as FileMetaDataInput;

        if (isNilOrEmpty(fileKey)) throw new BadRequest('Miss File Key!');

        // The file is read from the Learner's data folder and embedded here; nothing leaves the Local Service.
        const { content } = await localFileStore.read(fileKey);
        const pdf = await extractPdfText(content);
        const pages = pdfPagesToEmbed(pdf.pages);

        if (pages.length === 0) throw new BadRequest('No text content could be extracted from the PDF');

        const chunks = await this.embedder.chunk(pages.map(p => p.text));
        const passages: PdfPageToEmbed[] = pages.flatMap(({ pageNumber }, i) =>
            chunks[i].map(({ text }) => ({ pageNumber, text, charCount: [...text].length }))
        );
        const vectors = await this.embedder.embed(passages.map(p => p.text));

        const listEmbeddingAdapter = this.adapterChunkItemAfterEmbedding({
            topicId,
            type,
            embeddings: passages.map((passage, i) => ({ ...passage, embedding: vectors[i] })),
        });

        const storages = await this.storageVectorAfterEmbedding(listEmbeddingAdapter);

        return {
            type,
            // as the Python service answered: the number of pages that had text
            pageCount: pages.length,
            countEmbed: storages.length,
            data: storages,
        };
    }

    private adapterChunkItemAfterEmbedding({
        topicId,
        type,
        embeddings,
    }: {
        topicId: number;
        type: string;
        embeddings: Array<PdfPageToEmbed & { embedding: number[] }>;
    }): NewEmbedding[] {
        try {
            if (!embeddings || embeddings.length === 0) return [];

            return embeddings.map(({ embedding: vector, pageNumber, charCount, text }, index) => ({
                contentType: type,
                embedding: vector,
                embeddingModel: this.embedder.modelKey,
                embeddedText: text,
                originContent: {
                    content: {
                        charCount,
                    },
                    type: EnumContentSegmentType.OBJECT,
                },
                metadata: {
                    pageNumber,
                },
                topicId,
                chunkIndex: index,
            }));
        } catch (error) {
            logger.error('File Embedding Service:  adapterChunkItemAfterEmbedding', error);
            return [];
        }
    }
}

export const pdfFileEmbeddingService = new PdfFileEmbeddingService();
