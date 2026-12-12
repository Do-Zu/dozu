'use client';

import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { defaultLearnerUser, userFromLearner } from '@/lib/learner';
import { getLearner } from '@/services/learner/learner.service';
import { User } from '@/types/auth';

interface AuthContextType {
    user: User;
    isLoading: boolean;
    isAuthenticated: boolean;
    hasCompletedOnboarding: boolean;
    hasRole: (role: string) => boolean;
    hasPermission: (permission: string) => boolean;
    updateUser: (userData: Partial<User>) => void;
    markOnboardingComplete: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * Dozu has no accounts (ADR 0001): in the Desktop App and the Website alike the user is always the
 * Learner, so every page that asks `useAuth()` finds an authenticated user with the role "user".
 * `isLoading` is true only until the Local Service has answered GET /api/learner (at most a few
 * seconds), so first-run onboarding is known.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User>(defaultLearnerUser);
    const [isLoading, setIsLoading] = useState<boolean>(true);

    useEffect(() => {
        let cancelled = false;
        getLearner()
            .then((res) => {
                if (!cancelled && res?.data) setUser(userFromLearner(res.data));
            })
            .catch((error) => console.error('Could not load the Learner:', error))
            .finally(() => {
                if (!cancelled) setIsLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    // A few screens still read the Learner's id from localStorage('user'). This is a profile
    // cache without any token, and it replaces what an older sign-in may have left there.
    useEffect(() => {
        try {
            window.localStorage.setItem('user', JSON.stringify(user));
        } catch {
            // storage unavailable: those screens simply see no user id
        }
    }, [user]);

    const updateUser = useCallback((patch: Partial<User>) => setUser((prev) => ({ ...prev, ...patch })), []);
    const markOnboardingComplete = useCallback(
        () => setUser((prev) => ({ ...prev, hasCompletedOnboarding: true, isNewUser: false })),
        [],
    );

    const value = useMemo<AuthContextType>(
        () => ({
            user,
            isLoading,
            isAuthenticated: true,
            hasCompletedOnboarding: user.hasCompletedOnboarding,
            hasRole: (role: string) => user.roles.includes(role),
            hasPermission: (permission: string) => user.permissions.includes(permission),
            updateUser,
            markOnboardingComplete,
        }),
        [user, isLoading, updateUser, markOnboardingComplete],
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};
