// The Desktop App has no sign-in: the signed-in user is always the Learner, the one local user
// of this installation (users.user_id = 1, ADR 0001). This file maps what GET /api/learner returns
// to the `User` shape the rest of the UI already reads, so pages keep working unchanged.
import type { User, UserType } from '@/types/auth';
import { ROUTES } from '@/utils/constants/routes';

export const LEARNER_ID = 1;

/** What GET /api/learner returns (apps/api/src/controllers/learner), the fields the UI uses. */
export interface LearnerView {
    learnerId?: number;
    username?: string | null;
    fullName?: string | null;
    displayName?: string | null;
    avatarUrl?: string | null;
    isNewUser?: boolean | null;
    hasCompletedOnboarding?: boolean | null;
    createdAt?: string | null;
}

/** Used until the Local Service has answered: opens straight into the app, as an onboarded Learner. */
export const defaultLearnerUser = (): User => ({
    userId: LEARNER_ID,
    email: '',
    username: 'learner',
    fullName: 'Learner',
    roles: ['user'],
    permissions: [],
    avatarUrl: '',
    isNewUser: false,
    isActive: true,
    hasCompletedOnboarding: true,
});

export const userFromLearner = (learner: LearnerView): User => {
    const base = defaultLearnerUser();
    return {
        ...base,
        userId: learner.learnerId ?? base.userId,
        username: learner.username || base.username,
        fullName: learner.fullName || learner.displayName || base.fullName,
        avatarUrl: learner.avatarUrl || base.avatarUrl,
        isNewUser: learner.isNewUser ?? base.isNewUser,
        hasCompletedOnboarding: learner.hasCompletedOnboarding ?? base.hasCompletedOnboarding,
        createdAt: learner.createdAt ?? undefined,
    };
};

/** The Learner is never a guest: either first run (onboarding pending) or onboarded. */
export const learnerUserType = (user: User): UserType => {
    if (user.hasCompletedOnboarding) return 'onboarded_user';
    return user.isNewUser ? 'new_user' : 'returning_user';
};

/** Where the Desktop App opens: straight into the app, or into onboarding on first run. */
export const learnerStartPath = (user: User): string =>
    user.hasCompletedOnboarding ? ROUTES.HOME : ROUTES.ONBOARDING;
