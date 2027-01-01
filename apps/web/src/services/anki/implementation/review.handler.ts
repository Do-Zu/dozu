import { IAnkiResult } from '@/app/[locale]/flashcards/types/flashcard.type';
import { IAnkiRating, IAnkiStatus, IBaseIntervalWithDeviation, INextReviewInterval } from '@/types/anki';
import { IAnkiSetting } from '@/types/anki-setting/ankiSetting.type';
import { TimeUnit } from '@/utils';
import { addDays, addMinutes, differenceInHours } from 'date-fns';
import { IPrivateAnkiCard } from './anki-scheduler';
import Fuzz from './fuzz';
import {
    AGAIN_EASE_CHANGE,
    EASY_EASE_CHANGE,
    HARD_EASE_CHANGE,
    INVALID_RATING_MESSAGE,
    MAXIMUM_EASE,
    MINIMUM_EASE,
} from '../constants/anki.constant';

export default class ReviewStageHandler {
    private readonly fuzzHandler;
    constructor(private readonly ankiSetting: IAnkiSetting) {
        this.fuzzHandler = new Fuzz(ankiSetting);
    }

    private calculateDaysOverdue(lastReviewed: Date, nextReview: Date) {
        return Math.floor(differenceInHours(lastReviewed, nextReview) / 24);
    }

    private clampReviewInterval(reviewInterval: number) {
        const { minimumInterval, maximumInterval } = this.ankiSetting;
        const tempReviewInterval = Math.max(reviewInterval, minimumInterval);
        const result = Math.min(tempReviewInterval, maximumInterval);
        return result;
    }

    private changeEase(easinessFactor: string, change: number) {
        const ease = parseFloat(easinessFactor) + change;
        return Math.min(MAXIMUM_EASE, Math.max(MINIMUM_EASE, ease)).toFixed(3);
    }

    public handleReview(card: IPrivateAnkiCard, rating: IAnkiRating): IAnkiResult {
        let nextReview: Date;
        let nextReviewInterval: INextReviewInterval;
        let baseIntervalWithDeviation: IBaseIntervalWithDeviation | null = null;
        const { newInterval, intervalModifier, relearningSteps, hardInterval, easyBonus } = this.ankiSetting;
        if (rating === IAnkiRating.AGAIN) {
            // calculate ease and interval

            card.easinessFactor = this.changeEase(card.easinessFactor, AGAIN_EASE_CHANGE);
            card.reviewInterval = Math.round(card.reviewInterval * newInterval * intervalModifier);
            card.reviewInterval = this.clampReviewInterval(card.reviewInterval);

            if (relearningSteps.length > 0) {
                card.status = IAnkiStatus.RELEARNING;
                card.step = 0;
                nextReview = addMinutes(card.lastReviewed, relearningSteps[card.step]);
                nextReviewInterval = {
                    interval: relearningSteps[card.step],
                    timeUnit: TimeUnit.MINUTE,
                };
            } else {
                const { fuzzedInterval, fuzzDeviation } = this.fuzzHandler.getFuzzedInterval(card.reviewInterval);
                baseIntervalWithDeviation = {
                    baseInterval: card.reviewInterval,
                    deviation: fuzzDeviation,
                };
                card.reviewInterval = fuzzedInterval;
                nextReview = addDays(card.lastReviewed, card.reviewInterval);
                nextReviewInterval = {
                    interval: card.reviewInterval,
                    timeUnit: TimeUnit.DAY,
                };
            }
        } else if (rating === IAnkiRating.HARD) {
            // calculate ease and interval
            card.easinessFactor = this.changeEase(card.easinessFactor, HARD_EASE_CHANGE);
            card.reviewInterval = Math.round(card.reviewInterval * hardInterval * intervalModifier);
            card.reviewInterval = this.clampReviewInterval(card.reviewInterval);

            const { fuzzedInterval, fuzzDeviation } = this.fuzzHandler.getFuzzedInterval(card.reviewInterval);
            baseIntervalWithDeviation = {
                baseInterval: card.reviewInterval,
                deviation: fuzzDeviation,
            };
            card.reviewInterval = fuzzedInterval;
            nextReview = addDays(card.lastReviewed, card.reviewInterval);
            nextReviewInterval = {
                interval: card.reviewInterval,
                timeUnit: TimeUnit.DAY,
            };
        } else if (rating === IAnkiRating.GOOD) {
            // ease stays the same

            // apply days_overdue (situation when user review card later but still remember it)
            const daysOverdue = this.calculateDaysOverdue(card.lastReviewed, card.nextReview);
            if (daysOverdue >= 1) {
                card.reviewInterval = Math.round(
                    (card.reviewInterval + daysOverdue / 2) * parseFloat(card.easinessFactor) * intervalModifier,
                );
            } else {
                card.reviewInterval = Math.round(
                    card.reviewInterval * parseFloat(card.easinessFactor) * intervalModifier,
                );
            }
            card.reviewInterval = this.clampReviewInterval(card.reviewInterval);

            const { fuzzedInterval, fuzzDeviation } = this.fuzzHandler.getFuzzedInterval(card.reviewInterval);
            baseIntervalWithDeviation = {
                baseInterval: card.reviewInterval,
                deviation: fuzzDeviation,
            };
            card.reviewInterval = fuzzedInterval;
            nextReview = addDays(card.lastReviewed, card.reviewInterval);
            nextReviewInterval = {
                interval: card.reviewInterval,
                timeUnit: TimeUnit.DAY,
            };
        } else if (rating === IAnkiRating.EASY) {
            // apply days_overdue
            const daysOverdue = this.calculateDaysOverdue(card.lastReviewed, card.nextReview);
            if (daysOverdue >= 1) {
                card.reviewInterval = Math.round(
                    (card.reviewInterval + daysOverdue) *
                        parseFloat(card.easinessFactor) *
                        easyBonus *
                        intervalModifier,
                );
            } else {
                card.reviewInterval = Math.round(
                    card.reviewInterval * parseFloat(card.easinessFactor) * easyBonus * intervalModifier,
                );
            }

            card.reviewInterval = this.clampReviewInterval(card.reviewInterval);

            card.easinessFactor = this.changeEase(card.easinessFactor, EASY_EASE_CHANGE);

            const { fuzzedInterval, fuzzDeviation } = this.fuzzHandler.getFuzzedInterval(card.reviewInterval);
            baseIntervalWithDeviation = {
                baseInterval: card.reviewInterval,
                deviation: fuzzDeviation,
            };
            card.reviewInterval = fuzzedInterval;
            nextReview = addDays(card.lastReviewed, card.reviewInterval);
            nextReviewInterval = {
                interval: card.reviewInterval,
                timeUnit: TimeUnit.DAY,
            };
        } else {
            throw new Error(INVALID_RATING_MESSAGE);
        }
        return { ...card, nextReview, nextReviewInterval, baseIntervalWithDeviation };
    }
}
