'use client';

import { useAuth } from '@/contexts/auth/AuthContext';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';

import { ROUTES } from '@/utils/constants/routes';

/** Where the welcome and onboarding pages go when the Learner finishes or skips them. */
export function useAuthNavigation() {
    const { markOnboardingComplete, hasCompletedOnboarding } = useAuth();
    const router = useRouter();

    const handleSkipOnboarding = useCallback(() => {
        router.push(ROUTES.HOME);
    }, [router]);

    const handleOnboardingComplete = useCallback(() => {
        markOnboardingComplete();
        router.push(ROUTES.HOME);
    }, [markOnboardingComplete, router]);

    const handleWelcomeComplete = useCallback(() => {
        router.push(hasCompletedOnboarding ? ROUTES.HOME : ROUTES.ONBOARDING);
    }, [hasCompletedOnboarding, router]);

    return {
        handleSkipOnboarding,
        handleOnboardingComplete,
        handleWelcomeComplete,
    };
}
