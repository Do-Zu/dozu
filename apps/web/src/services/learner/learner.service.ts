import { getRequest, postRequest } from '@/api/api';
import type { LearnerView } from '@/lib/learner';

/** GET /api/learner: the one local Learner. Answers without a token; the Local Service knows who it is. */
export const getLearner = () => getRequest<unknown, LearnerView>('/learner', { timeout: 5000 });

/** POST /api/onboarding/skip: remembers the skip, so the app opens on home from now on. */
export const skipOnboarding = () => postRequest('/onboarding/skip', {}, { timeout: 5000 });
