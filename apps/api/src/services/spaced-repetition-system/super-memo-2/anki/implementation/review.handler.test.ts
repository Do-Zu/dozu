import { DEFAULT_ANKI_SETTING } from '@/services/anki-setting/constant';
import { IAnkiSetting } from '@/types/anki-setting/ankiSetting.type';
import { IAnkiCard, IAnkiRating, IAnkiStatus } from '../../anki.service';
import AnkiScheduler from './anki-scheduler';

const setting = {
    ...DEFAULT_ANKI_SETTING,
    learningSteps: [...DEFAULT_ANKI_SETTING.learningSteps],
    relearningSteps: [...DEFAULT_ANKI_SETTING.relearningSteps],
    ankiSettingId: 1,
    userId: 1,
    name: 'Default',
} as IAnkiSetting;

const reviewCard = (easinessFactor = '2.50'): IAnkiCard => ({
    flashcardId: 1,
    status: IAnkiStatus.REVIEW,
    step: null,
    easinessFactor,
    lastReviewed: new Date(),
    nextReview: new Date(),
    reviewInterval: 10,
});

const scheduler = new AnkiScheduler(setting);

describe('ease of a card in review', () => {
    it.each([
        ['Easy adds 0.15', IAnkiRating.EASY, '2.650'],
        ['Good leaves it', IAnkiRating.GOOD, '2.50'],
        ['Hard takes 0.15', IAnkiRating.HARD, '2.350'],
        ['Again takes 0.20', IAnkiRating.AGAIN, '2.300'],
    ])('%s', (_label, rating, expected) => {
        expect(scheduler.schedule(reviewCard(), rating).easinessFactor).toBe(expected);
    });

    it.each([IAnkiRating.HARD, IAnkiRating.AGAIN])('never drops below 1.3 (rating %s)', rating => {
        expect(scheduler.schedule(reviewCard('1.35'), rating).easinessFactor).toBe('1.300');
    });

    // The column is decimal(3,2): anything from 10 up is a "numeric field overflow".
    it('stops at 5 however many times the card is rated Easy', () => {
        let card = reviewCard();
        for (let i = 0; i < 40; i++) card = scheduler.schedule(card, IAnkiRating.EASY);

        expect(card.easinessFactor).toBe('5.000');
    });
});

describe('the default maximum interval', () => {
    it('brings a card back within a year even after a long run of on-time Easy ratings', () => {
        let card = reviewCard();
        for (let i = 0; i < 20; i++) {
            card = scheduler.schedule(card, IAnkiRating.EASY);
            expect(card.reviewInterval).toBeLessThanOrEqual(365);
        }
    });
});
