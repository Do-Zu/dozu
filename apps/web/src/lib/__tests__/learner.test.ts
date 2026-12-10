import { describe, expect, it } from 'vitest';
import { LEARNER_ID, defaultLearnerUser, learnerStartPath, learnerUserType, userFromLearner } from '../learner';

describe('the Learner as the signed-in user', () => {
    it('is always the one local Learner, with no token and no admin or teacher role', () => {
        const user = defaultLearnerUser();
        expect(user.userId).toBe(LEARNER_ID);
        expect(user.roles).toEqual(['user']);
        expect(user).not.toHaveProperty('accessToken');
    });

    it('opens straight into the app unless the server says onboarding is pending', () => {
        expect(defaultLearnerUser().hasCompletedOnboarding).toBe(true);
        expect(defaultLearnerUser().isNewUser).toBe(false);
    });

    it('takes name, avatar and onboarding state from GET /api/learner', () => {
        const user = userFromLearner({
            learnerId: 1,
            username: 'learner',
            fullName: 'Ada Lovelace',
            displayName: 'Ada',
            avatarUrl: 'https://example.test/a.png',
            isNewUser: true,
            hasCompletedOnboarding: false,
            createdAt: '2026-01-01T00:00:00.000Z',
        });
        expect(user).toMatchObject({
            userId: 1,
            username: 'learner',
            fullName: 'Ada Lovelace',
            avatarUrl: 'https://example.test/a.png',
            isNewUser: true,
            hasCompletedOnboarding: false,
            roles: ['user'],
        });
    });

    it('falls back to the display name, then to "Learner", when there is no full name', () => {
        expect(userFromLearner({ displayName: 'Ada' }).fullName).toBe('Ada');
        expect(userFromLearner({}).fullName).toBe('Learner');
    });

    it('treats null columns from the database as missing', () => {
        const user = userFromLearner({ fullName: null, displayName: null, avatarUrl: null });
        expect(user.fullName).toBe('Learner');
        expect(user.avatarUrl).toBe('');
    });
});

describe('where the Desktop App opens', () => {
    it('goes to home for an onboarded Learner', () => {
        const user = defaultLearnerUser();
        expect(learnerUserType(user)).toBe('onboarded_user');
        expect(learnerStartPath(user)).toBe('/home');
    });

    it('goes to onboarding on first run, never to a welcome, sign-in or sign-up page', () => {
        const user = userFromLearner({ isNewUser: true, hasCompletedOnboarding: false });
        expect(learnerUserType(user)).toBe('new_user');
        expect(learnerStartPath(user)).toBe('/onboarding');
        expect(learnerUserType({ ...user, isNewUser: false })).toBe('returning_user');
        expect(learnerStartPath({ ...user, isNewUser: false })).toBe('/onboarding');
    });
});
