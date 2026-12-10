import type { CurrentUser } from '@/desktop/learner';
import { ITopic } from '@/types/topic/topic.type';

declare global {
    namespace Express {
        interface Request {
            currentUser?: CurrentUser;
            validated?: {
                params?: {
                    topicId?: number;
                    flashcardId?: number;
                    requestId?: number;
                    feedId?: number;
                    settingId?: number;
                    noteId?: number;
                };
                body?: any;
                query?: any;
            };
            resources?: {
                topic?: ITopic;
            };
        }
    }
}

export {};
