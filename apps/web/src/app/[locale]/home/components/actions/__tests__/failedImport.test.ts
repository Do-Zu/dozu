import { beforeEach, describe, expect, it, vi } from 'vitest';
import { postRequest } from '@/api/api';
import topicService from '@/services/topic/topic.service';
import { RESOURCE_CONTENT_TYPE, ResourceContentType } from '../constants/resource';
import { resourceService } from '../services/contentCreation.service';

vi.mock('@/api/api', () => ({ postRequest: vi.fn(), getRequest: vi.fn() }));
vi.mock('@/services/topic/topic.service', () => ({ default: { createTopic: vi.fn(), deleteTopic: vi.fn() } }));

const createTopic = vi.mocked(topicService.createTopic);
const deleteTopic = vi.mocked(topicService.deleteTopic);
const post = vi.mocked(postRequest);

const importVideo = () =>
    resourceService.createTopicContent({
        name: 'A video',
        description: '',
        contentType: RESOURCE_CONTENT_TYPE.YOUTUBE as ResourceContentType,
        payloadMetaData: { url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' } as never,
    });

describe('an import that fails', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        createTopic.mockResolvedValue({ topicId: 12 } as never);
        deleteTopic.mockResolvedValue(12);
    });

    it('removes the lesson it made for the source', async () => {
        post.mockRejectedValue(new Error('Embedding is unavailable'));

        await expect(importVideo()).rejects.toThrow('Embedding is unavailable');
        expect(deleteTopic).toHaveBeenCalledWith(12);
    });

    it('removes the lesson when the failing step comes before the source, as a file upload does', async () => {
        const upload = () => Promise.reject(new Error('Upload failed'));

        await expect(resourceService.createTopicWith({ name: 'A file', description: '' }, upload)).rejects.toThrow(
            'Upload failed',
        );
        expect(deleteTopic).toHaveBeenCalledWith(12);
    });

    it('still reports why the import failed when the lesson cannot be removed', async () => {
        post.mockRejectedValue(new Error('Embedding is unavailable'));
        deleteTopic.mockRejectedValue(new Error('offline'));

        await expect(importVideo()).rejects.toThrow('Embedding is unavailable');
    });

    it('keeps the lesson of an import that succeeds', async () => {
        post.mockResolvedValue({} as never);

        await expect(importVideo()).resolves.toEqual({ topicId: 12 });
        expect(deleteTopic).not.toHaveBeenCalled();
    });
});
