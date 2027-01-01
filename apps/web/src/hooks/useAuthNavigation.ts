'use client';

import { useAuth } from '@/contexts/auth/AuthContext';
import { skipOnboarding } from '@/services/learner/learner.service';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';

import { ROUTES } from '@/utils/constants/routes';

/** Where the welcome and onboarding pages go when the Learner finishes or skips them. */
export function useAuthNavigation() {
    const { markOnboardingComplete, hasCompletedOnboarding } = useAuth();
    const router = useRouter();

    const handleSkipOnboarding = useCallback(async () => {
        try {
            await skipOnboarding();
            markOnboardingComplete();
        } catch (error) {
            // Still let the Learner in; onboarding is offered again on the next start.
            console.error('Could not save the skipped onboarding:', error);
        }
        router.push(ROUTES.HOME);
    }, [markOnboardingComplete, router]);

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
