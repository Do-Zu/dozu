import flashcardRepo from '@/repositories/flashcard/v2/flashcard.repo';
import ankiSettingService from '@/services/anki-setting/ankiSetting.service';
import { startOfDay } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';

/** How many more cards the lesson may serve today, under "new cards per day" and "maximum reviews per day". */
export interface IDailyAllowance {
    newCards: number;
    reviewCards: number;
}

export interface IDailyAllowanceInput {
    topicId: number;
    userId: number;
    /** The client's current instant and timezone: a day is the learner's local day. */
    currentDate: string;
    timezone: string;
}

export async function getDailyAllowance({
    topicId,
    userId,
    currentDate,
    timezone,
}: IDailyAllowanceInput): Promise<IDailyAllowance> {
    const dayStart = fromZonedTime(startOfDay(toZonedTime(currentDate, timezone)), timezone);
    const limits = await ankiSettingService.getDailyLimits(topicId, userId);
    const done = await flashcardRepo.countStudiedSince(topicId, userId, dayStart.toISOString());

    return {
        newCards: Math.max(0, limits.newCardsPerDay - done.introduced),
        reviewCards: Math.max(0, limits.maximumReviewsPerDay - done.reviewed),
    };
}

/**
 * Keeps the due cards the allowance has room for, in the order given. Cards being learned or relearned are
 * already started, so no limit holds them back.
 */
export function applyDailyAllowance<T extends { learningState?: { status: string } }>(
    cards: T[],
    allowance: IDailyAllowance
): T[] {
    let { newCards, reviewCards } = allowance;
    return cards.filter(card => {
        if (card.learningState?.status === 'new') return newCards-- > 0;
        if (card.learningState?.status === 'review') return reviewCards-- > 0;
        return true;
    });
}
