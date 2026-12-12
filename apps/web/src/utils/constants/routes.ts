import { ContentType } from '@/app/[locale]/generate/components/ContentGenerationPreview';

export const ROUTES = Object.freeze({
    LANDING: '/',
    HOME: '/home',
    LOGIN: '/auth/login',
    REGISTER: '/auth/register',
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
    PROFILE_PASSWORD: '/setting/profile/password',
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

// Route groups for easier management
export const AUTH_ROUTES = [ROUTES.LOGIN, ROUTES.REGISTER] as const;
export const GUEST_ROUTES = [ROUTES.WELCOME] as const;
export const PROTECTED_ROUTES = [
    ROUTES.GENERATE,
    ROUTES.SCHEDULE,
    ROUTES.FLASHCARD,
    ROUTES.FLASHCARD_CREATE,
    ROUTES.PROGRESS,
] as const;
export const ONBOARDING_ROUTES = [ROUTES.ONBOARDING] as const;

// Route access levels
export const ROUTE_ACCESS = {
    PUBLIC: 'public',
    GUEST_ONLY: 'guest_only',
    AUTHENTICATED: 'authenticated',
    NEW_USER: 'new_user',
    ONBOARDED: 'onboarded',
} as const;

// Route configuration with access levels
export const ROUTE_CONFIG = {
    [ROUTES.HOME]: ROUTE_ACCESS.PUBLIC,
    [ROUTES.LOGIN]: ROUTE_ACCESS.GUEST_ONLY,
    [ROUTES.REGISTER]: ROUTE_ACCESS.GUEST_ONLY,
    [ROUTES.WELCOME]: ROUTE_ACCESS.GUEST_ONLY,
    [ROUTES.ONBOARDING]: ROUTE_ACCESS.AUTHENTICATED,
    [ROUTES.GENERATE]: ROUTE_ACCESS.ONBOARDED,
    [ROUTES.FLASHCARD]: ROUTE_ACCESS.ONBOARDED,
    [ROUTES.FLASHCARD_CREATE]: ROUTE_ACCESS.ONBOARDED,
    [ROUTES.SCHEDULE]: ROUTE_ACCESS.ONBOARDED,
    [ROUTES.PROGRESS]: ROUTE_ACCESS.ONBOARDED,
    [ROUTES.UNAUTHORIZED]: ROUTE_ACCESS.PUBLIC,
    [ROUTES.PROFILE]: ROUTE_ACCESS.ONBOARDED,
} as const;
