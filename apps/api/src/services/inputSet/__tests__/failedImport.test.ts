import { inputSetService } from '../inputSet.service';
import { deleteInputSet, insertInputSet } from '@/repositories/inputSet.repo';
import { embeddingService } from '@/services/embedding/v1/embedding.service';

jest.mock('@/repositories/inputSet.repo', () => ({
    insertInputSet: jest.fn(),
    deleteInputSet: jest.fn(),
    getInputSetByTopicId: jest.fn(),
}));
jest.mock('@/services/embedding/v1/embedding.service', () => ({ embeddingService: { generateEmbedding: jest.fn() } }));
jest.mock('@/services/uploads/files/localFileStore.service', () => ({ localFileStore: {} }));
jest.mock('@/services/youtube/youtube.service', () => ({ __esModule: true, default: {} }));

const insert = jest.mocked(insertInputSet);
const remove = jest.mocked(deleteInputSet);
const embed = jest.mocked(embeddingService.generateEmbedding);

const addFile = () =>
    inputSetService.handleInsertResource({
        userId: 1,
        topicId: 3,
        contentType: 'file',
        metadata: { fileKey: 'key:notes.pdf' } as never,
    });

describe('adding a source whose vectors cannot be made', () => {
    beforeEach(() => {
        insert.mockResolvedValue({ setId: 9 } as never);
        remove.mockResolvedValue();
    });

    it('takes the source row back out and reports why', async () => {
        embed.mockRejectedValue(new Error('Embedding is unavailable'));

        await expect(addFile()).rejects.toThrow('Embedding is unavailable');
        expect(remove).toHaveBeenCalledWith(9);
    });

    it('keeps the row of a source that was embedded', async () => {
        embed.mockResolvedValue({} as never);

        await expect(addFile()).resolves.toMatchObject({ inputSet: { setId: 9 } });
        expect(remove).not.toHaveBeenCalled();
    });
});
