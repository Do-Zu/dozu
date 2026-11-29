import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useSessionStorage } from '@/hooks/useSessionStorage';
import { ILearningMode } from '@/stores/features/class-based-learning/learningModeSlice';
import { User } from '@/types/auth';
import { getISOTime, isNilOrEmpty } from '@/utils';
import { MODE_ACCESS_PAGE_ROLE } from '@/utils/constants/common.constant';
import { useCallback } from 'react';
import { isDesktopBuild } from '@/configs/desktopRuntime';
import { useDesktopAuthStorage } from '@/contexts/auth/desktopAuthStorage';

/**
 * Hook for managing authentication data in localStorage
 */
function useWebsiteAuthStorage() {
    const [user, setUserData, removeUser] = useLocalStorage<User | null>('user', null);

    const [isLoggedIn, setIsLoggedIn, removeLoginStatus] = useLocalStorage<boolean>('isLoggedIn', false);

    const [learningMode, setLearningMode, removeLearningMode] = useLocalStorage<ILearningMode>(
        'learningMode',
        MODE_ACCESS_PAGE_ROLE.personal,
    );

    const [currentPlan, setCurrentPlan, removeCurrentPlanSession] = useSessionStorage('currentPlanUser');

    const [redirectChain, setRedirectChain, removeRedirectChain] =
        useSessionStorage<string>('auth_redirect_destination');

    const setAuthData = useCallback(
        (userData: User) => {
            const userWithTimestamp = {
                ...userData,
                lastLoginAt: getISOTime(),
            };
            setUserData(userWithTimestamp);
            setIsLoggedIn(true);
        },
        [setUserData, setIsLoggedIn],
    );

    const updateUser = useCallback(
        (updatedUser: Partial<User>) => {
            setUserData((prevUser) => (prevUser ? { ...prevUser, ...updatedUser } : null));
        },
        [setUserData],
    );

    const markOnboardingComplete = useCallback(() => {
        updateUser({ hasCompletedOnboarding: true, isNewUser: false });
    }, [updateUser]);

    const updateLastLogin = useCallback(() => {
        updateUser({ lastLoginAt: new Date().toISOString() });
    }, [updateUser]);

    const clearAuthData = useCallback(() => {
        removeUser();
        removeLoginStatus();
        removeLearningMode();
        removeRedirectChain();
        removeCurrentPlanSession();
    }, [removeUser, removeLoginStatus, removeLearningMode]);

    const isAuthenticated = useCallback(() => {
        return !!isLoggedIn && !isNilOrEmpty(user);
    }, [isLoggedIn, user]);

    return {
        user,
        isLoggedIn,

        setAuthData,
        updateUser,
        markOnboardingComplete,
        updateLastLogin,
        clearAuthData,

        isAuthenticated: isAuthenticated(),
    };
}

export const useAuthStorage = isDesktopBuild ? useDesktopAuthStorage : useWebsiteAuthStorage;
