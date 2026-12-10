'use client';

import AuthSkeleton from '@/components/ui/auth-skeleton';
import { useAuth } from '@/contexts/auth/AuthContext';
import { IS_DESKTOP_TARGET } from '@/lib/desktop-target';
import { learnerStartPath } from '@/lib/learner';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useRoleChecker } from '@/hooks/useRoleChecker';
import { ILearningMode, setLearningMode } from '@/stores/features/class-based-learning/learningModeSlice';
import { MODE_ACCESS_PAGE_ROLE } from '@/utils/constants/common.constant';
import { ROUTES } from '@/utils/constants/routes';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useDispatch } from 'react-redux';

function HomePage() {
    const { isAuthenticated, isLoading, user } = useAuth();
    const router = useRouter();

    const [storedValue] = useLocalStorage<ILearningMode>('learningMode', MODE_ACCESS_PAGE_ROLE.personal);
    const { isTeacher, isAdmin } = useRoleChecker();
    const dispatch = useDispatch();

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

        if (isTeacher) {
            // dispatch(setLearningMode(MODE_ACCESS_PAGE_ROLE.classBased));
            router.push(ROUTES.TEACHER.HOME);
            return;
        }

        // For regular users, set learning mode and go to home
        // dispatch(setLearningMode(storedValue));
        router.push(ROUTES.HOME);
    }, [isAuthenticated, isLoading, user, isTeacher, isAdmin]);

    return <AuthSkeleton />;
}

export default HomePage;
