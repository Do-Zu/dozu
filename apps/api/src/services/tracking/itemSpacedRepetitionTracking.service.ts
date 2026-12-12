import itemSpacedRepetitionTrackingRepo from '@/repositories/tracking/itemSpacedRepetitionTracking.repo';
import { ICreateTrackingRecord } from '@/types/tracking/itemSpacedRepetitionTracking.type';

class ItemSpacedRepetitionTrackingService {
    public async insertSpacedRepetitionTrackingForFlashcards(
        userId: number,
        topicId: number,
        flashcardIds: number[]
    ): Promise<void> {
        const data: ICreateTrackingRecord[] = flashcardIds.map(flashcardId => ({
            userId,
            topicId,
            itemId: flashcardId,
            type: 'flashcard',
            step: 0,
        }));

        await itemSpacedRepetitionTrackingRepo.initializeTrackingRecords(data);
    }
}

export default new ItemSpacedRepetitionTrackingService();
