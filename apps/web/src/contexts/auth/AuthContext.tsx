'use client';

import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { useAuthStorage } from '@/app/[locale]/auth/hooks/useAuthStorage';
import { IS_DESKTOP_TARGET } from '@/lib/desktop-target';
import { defaultLearnerUser, learnerUserType, userFromLearner } from '@/lib/learner';
import { getLearner } from '@/services/learner/learner.service';
import { getAllFeatureBelongPlan, getCurrentPlanSubscription } from '@/services/features/feature.service';
import { ICurrentPlan } from '@/services/features/feature.type';
import { User, UserType } from '@/types/auth';
import { getUserType } from '@/utils/auth/redirectService';
import { isEmpty, safeDestructure } from '@/utils';

interface AuthContextType {
    user: User | null | undefined;
    isLoading: boolean;
    isAuthenticated: boolean;
    hasCompletedOnboarding: boolean;
    userType: UserType;
    currentPlanUser: ICurrentPlan | null;
    setAuthData: (userData: User) => void;
    clearAuthData: () => void;
    hasRole: (role: string) => boolean;
    hasPermission: (permission: string) => boolean;
    updateUser: (userData: Partial<User>) => void;
    markOnboardingComplete: () => void;
    refreshUserPlan: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function WebsiteAuthProvider({ children }: { children: ReactNode }) {
    const [isLoading, setIsLoading] = useState<boolean>(false);

    const { isAuthenticated, user, setAuthData, updateUser, clearAuthData, markOnboardingComplete } = useAuthStorage();

    const [currentPlanUser, setCurrentPlanUser] = useState<ICurrentPlan | null>(null)

    const checkAuthStatus = useCallback(async () => {
        try {
            setIsLoading(true);

            if (!isAuthenticated) {
                clearAuthData();
                setCurrentPlanUser(null);
                return;
            }
        } catch (error) {
            console.error('Error checking authentication status:', error);
        } finally {
            setIsLoading(false);
        }
    }, [isAuthenticated]);

    const getUserCurrentPlan = useCallback(async () => {
        const { data } = await getCurrentPlanSubscription();

        const { plan, subscription } = data;

        if (!plan || !plan?.planId) {
            setCurrentPlanUser(null);
            return;
        }

        const { data: features } = await getAllFeatureBelongPlan(plan.planId);

        if (isEmpty(features)) {
            setCurrentPlanUser(null);
            return;
        }

        const { createdAt, currentPeriodEnd, currentPeriodStart, updatedAt, status } = safeDestructure(subscription);

        const subscriptionInfoCache = { createdAt, currentPeriodEnd, currentPeriodStart, updatedAt, status };

        const planWithFeatures = {
            plan,
            features,
            subscription: subscriptionInfoCache,
        };

        setCurrentPlanUser(planWithFeatures);
    }, []);

    useEffect(() => {
        checkAuthStatus();
    }, []);

    useEffect(() => {
        if (isAuthenticated && isEmpty(currentPlanUser)) {
            getUserCurrentPlan();
        }
    }, [isAuthenticated]);

    const hasRole = useCallback(
        (role: string): boolean => {
            return user?.roles.includes(role) ?? false;
        },
        [user?.roles],
    );

    const hasPermission = useCallback(
        (permission: string): boolean => {
            return user?.permissions?.includes(permission) ?? false;
        },
        [user?.permissions],
    );

    const contextValue = useMemo(() => {
        const userType = getUserType(isAuthenticated, user);
        const isNewUser = userType === 'new_user';
        const hasCompletedOnboarding = user?.hasCompletedOnboarding ?? false;

        return {
            user,
            isLoading,
            isAuthenticated,
            isNewUser,
            hasCompletedOnboarding,
            userType,
            currentPlanUser,
            setAuthData,
            clearAuthData,
            hasRole,
            hasPermission,
            updateUser,
            markOnboardingComplete,
            refreshUserPlan: getUserCurrentPlan,
        };
    }, [user, isLoading, currentPlanUser, clearAuthData]);

    return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

/**
 * The Desktop App has no sign-in (ADR 0001): the signed-in user is always the Learner, so every
 * page that asks `useAuth()` finds an authenticated user with the role "user". Nothing is a login
 * state any more, so nothing redirects to a login page. `isLoading` is true only until the Local
 * Service has answered GET /api/learner (at most a few seconds), so first-run onboarding is known.
 */
const noop = () => undefined;
const noopAsync = async () => undefined;

function DesktopAuthProvider({ children }: { children: ReactNode }) {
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
            userType: learnerUserType(user),
            currentPlanUser: null,
            setAuthData: noop,
            clearAuthData: noop,
            hasRole: (role: string) => user.roles.includes(role),
            hasPermission: (permission: string) => user.permissions.includes(permission),
            updateUser,
            markOnboardingComplete,
            refreshUserPlan: noopAsync,
        }),
        [user, isLoading, updateUser, markOnboardingComplete],
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Chosen at build time, so the Desktop bundle carries none of the Website's sign-in state.
export const AuthProvider = IS_DESKTOP_TARGET ? DesktopAuthProvider : WebsiteAuthProvider;

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};
