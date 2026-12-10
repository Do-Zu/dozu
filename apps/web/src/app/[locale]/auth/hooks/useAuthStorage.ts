import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useSessionStorage } from '@/hooks/useSessionStorage';
import { User } from '@/types/auth';
import { getISOTime, isNilOrEmpty } from '@/utils';
import { useCallback } from 'react';

/**
 * Hook for managing authentication data in localStorage
 */
export function useAuthStorage() {
    const [user, setUserData, removeUser] = useLocalStorage<User | null>('user', null);

    const [isLoggedIn, setIsLoggedIn, removeLoginStatus] = useLocalStorage<boolean>('isLoggedIn', false);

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
        removeRedirectChain();
    }, [removeUser, removeLoginStatus, removeRedirectChain]);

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
