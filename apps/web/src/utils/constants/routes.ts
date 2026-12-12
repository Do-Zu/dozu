import { ContentType } from '@/app/[locale]/generate/components/ContentGenerationPreview';

export const ROUTES = Object.freeze({
    LANDING: '/',
    HOME: '/home',
    WELCOME: '/welcome',
    ONBOARDING: '/onboarding',
    GENERATE: '/generate',
    FLASHCARD: '/flashcard',
    FLASHCARD_CREATE: '/flashcard/create',
    FLASHCARDS_EDIT: (topicId: string | number) => `/flashcards/edit/${topicId}`,
    FLASHCARDS_BROWSE: (topicId: string | number) => `/flashcards/browse/${topicId}`,
    FLASHCARDS_LEARNING: (topicId: string | number) => `/flashcards/learning/${topicId}`,
    QUIZ_DASBOARD: (topicId: string | number) => `/quiz/${topicId}/quiz-type`,
    SETTING_SCHEDULE_SETUP: '/setting/schedule-setup',
    SETTING_PROVIDERS: '/setting/providers',
    UNAUTHORIZED: '/unauthorized',
    SCHEDULE: '/schedule',
    LIBRARY: '/library',
    PROGRESS: '/progress',
    PROFILE: '/setting/profile',
    PROFILE_EDIT: '/setting/profile/edit',
    PROFILE_AVATAR: '/setting/profile/avatar',
    PROFILE_NOTIFICATIONS: '/setting/profile/notifications',
    PROFILE_PRIVACY: '/setting/profile/privacy',
    PROFILE_SETTINGS: '/setting/profile/settings',
    FEYNMAN_REVIEW: (topicId: string | number, method: string) => `/feynman/${topicId}?method=${method}`,
    ANKI_SETTINGS: (topicId: string | number) => `/topics/${topicId}/settings/anki`,
    TOPIC_WORKSPACE: ({ topicId, tab }: { topicId: number; tab?: ContentType | null }) =>
        tab ? `/topics/${topicId}?tab=${tab}` : `/topics/${topicId}`,

    // ======================= ADMIN ROUTES ========================

    ADMIN: '/admin',
    ADMIN_STATISTICS: '/admin/stats',

    // Feedback Dashboard
    ADMIN_FEEDBACK: '/admin/feedback',
    ADMIN_FEEDBACK_LIST: (query?: string) => (query ? `/admin/feedback?${query}` : '/admin/feedback'),
    ADMIN_FEEDBACK_UPDATE: (id: string | number) => `/admin/feedback/${id}`,
    ADMIN_FEEDBACK_AUTO_IGNORE: '/admin/feedback/ops/auto-ignore',

    MINDMAP_EDIT: (topicId: string | number) => `/mindmap/${topicId}`,

    QUIZ_START: (topicId: string | number) => `/quiz/${topicId}/quiz-type`,
    QUIZ_EDIT: (topicId: string | number) => `/question/edit/${topicId}`,

    // ======================= GAMES ========================
    FLASHCARDS_BRAIN_CHASE: (topicId: string | number) => `/games/brain-chase?topicId=${topicId}`,
    FLASHCARDS_MEMORY_MATCH: (topicId: string | number) => `/games/memory-match?topicId=${topicId}`,
});
