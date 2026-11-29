'use client';

import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';

import { useAuthStorage } from '@/app/[locale]/auth/hooks/useAuthStorage';
import { getAllFeatureBelongPlan, getCurrentPlanSubscription } from '@/services/features/feature.service';
import { ICurrentPlan } from '@/services/features/feature.type';
import { User, UserType } from '@/types/auth';
import { getUserType } from '@/utils/auth/redirectService';
import { isEmpty, safeDestructure } from '@/utils';
import { isDesktopBuild } from '@/configs/desktopRuntime';
import { loadDesktopOwner } from './desktopAuthStorage';
import LoadingPage from '@/app/loading';
import en from '../../../messages/en/common.json';
import vi from '../../../messages/vi/common.json';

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

export function AuthProvider({ children }: { children: ReactNode }) {
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [desktopSessionFailed, setDesktopSessionFailed] = useState(false);
    const pathname = usePathname();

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
        if (isDesktopBuild) return;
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
        if (!isDesktopBuild) {
            void checkAuthStatus();
            return;
        }

        let disposed = false;
        void loadDesktopOwner().catch(() => {
            if (!disposed) setDesktopSessionFailed(true);
        });
        return () => { disposed = true; };
    }, []);

    useEffect(() => {
        if (!isDesktopBuild && isAuthenticated && isEmpty(currentPlanUser)) {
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

    if (isDesktopBuild && !isAuthenticated) {
        if (!desktopSessionFailed) return <LoadingPage />;
        const message = pathname?.split('/')[1] === 'vi' ? vi.desktopSession : en.desktopSession;
        return (
            <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-4 p-6 text-center">
                <p role="alert">{message.unavailable}</p>
                <button type="button" className="rounded-md border px-4 py-2" onClick={() => window.location.reload()}>
                    {message.retry}
                </button>
            </main>
        );
    }

    return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};
