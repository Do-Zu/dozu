export interface User {
    userId: string | number;
    email: string;
    username: string;
    fullName: string;
    roles: string[];
    permissions: string[];
    avatarUrl: string;
    isNewUser: boolean;
    isActive: boolean;
    hasCompletedOnboarding: boolean;
    onboardingStep?: number;
    createdAt?: string;
    lastLoginAt?: string;
}
