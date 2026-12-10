import { getRequest } from '@/api/api';
import type { LearnerView } from '@/lib/learner';

/** GET /api/learner: the one local Learner. Answers without a token; the Local Service knows who it is. */
export const getLearner = () => getRequest<unknown, LearnerView>('/learner', { timeout: 5000 });
