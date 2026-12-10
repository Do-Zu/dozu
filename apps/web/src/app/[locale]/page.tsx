'use client';

import AuthSkeleton from '@/components/ui/auth-skeleton';
import { useAuth } from '@/contexts/auth/AuthContext';
import { IS_DESKTOP_TARGET } from '@/lib/desktop-target';
import { learnerStartPath } from '@/lib/learner';
import { useRoleChecker } from '@/hooks/useRoleChecker';
import { ROUTES } from '@/utils/constants/routes';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

function HomePage() {
    const { isAuthenticated, isLoading, user } = useAuth();
    const router = useRouter();

    const { isAdmin } = useRoleChecker();

    useEffect(() => {
        if (IS_DESKTOP_TARGET) {
            // No sign-in in the Desktop App: open straight into the app (or onboarding on first run).
            if (!isLoading && user) router.push(learnerStartPath(user));
            return;
        }

        if (!isAuthenticated) {
            router.push(ROUTES.WELCOME);
            return;
        }

        if (isAdmin) {
            router.push(ROUTES.ADMIN);
            return;
        }

        router.push(ROUTES.HOME);
    }, [isAuthenticated, isLoading, user, isAdmin]);

    return <AuthSkeleton />;
}

export default HomePage;
