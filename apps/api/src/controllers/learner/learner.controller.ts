import type { Request, Response } from 'express';
import { BadRequest, NotFoundError } from '@/core/error';
import { SuccessResponse } from '@/core/success';
import ProfileRepository from '@/repositories/profile/profile.repo';
import type { SelectUser } from '@/models/user.model';
import { getUserIdFromRequest } from '@/utils/auth/authHelpers.utils';

const profiles = new ProfileRepository();

/** What the Learner can see and change about themselves. Never the password hash, role or verification flags. */
const toLearnerView = (user: SelectUser) => ({
    learnerId: user.userId,
    username: user.username,
    fullName: user.fullName,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    bio: user.bio,
    location: user.location,
    difficultyLevel: user.difficultyLevel,
    preferences: user.preferences,
    learningGoals: user.learningGoals,
    studyPreferences: user.studyPreferences,
    isNewUser: user.isNewUser,
    hasCompletedOnboarding: user.hasCompletedOnboarding,
    createdAt: user.createdAt,
});

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const textLimits = { fullName: 100, displayName: 100, location: 100, difficultyLevel: 20, bio: 5000, avatarUrl: 2000 } as const;
const objectFields = ['preferences', 'learningGoals', 'studyPreferences'] as const;

/** Picks the fields the Learner may set; anything else in the body (id, username, email, role, password) is ignored. */
const parseUpdate = (body: unknown) => {
    if (!isPlainObject(body)) throw new BadRequest('Expected a JSON object');
    const update: Record<string, string | Record<string, unknown>> = {};

    for (const [field, max] of Object.entries(textLimits)) {
        const value = body[field];
        if (value === undefined) continue;
        if (typeof value !== 'string') throw new BadRequest(`${field} must be text`);
        if (value.length > max) throw new BadRequest(`${field} must be at most ${max} characters`);
        update[field] = value;
    }
    for (const field of objectFields) {
        const value = body[field];
        if (value === undefined) continue;
        if (!isPlainObject(value)) throw new BadRequest(`${field} must be an object`);
        update[field] = value;
    }

    if (Object.keys(update).length === 0) throw new BadRequest('Nothing to update');
    return update;
};

/** GET /api/learner: the one Learner of this installation. */
export const getLearner = async (req: Request, res: Response): Promise<void> => {
    const user = await profiles.getUserById(getUserIdFromRequest(req));
    if (!user) throw new NotFoundError('Learner not found');
    SuccessResponse.ok(res, toLearnerView(user));
};

/** PATCH /api/learner: change the Learner's own details. */
export const updateLearner = async (req: Request, res: Response): Promise<void> => {
    const user = await profiles.updateProfile(getUserIdFromRequest(req), parseUpdate(req.body));
    SuccessResponse.ok(res, toLearnerView(user), 'Learner updated');
};
