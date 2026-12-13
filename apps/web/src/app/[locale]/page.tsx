'use client';

import AuthSkeleton from '@/components/ui/auth-skeleton';
import { useAuth } from '@/contexts/auth/AuthContext';
import { learnerStartPath } from '@/lib/learner';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

function HomePage() {
    const { isLoading, user } = useAuth();
    const router = useRouter();

    useEffect(() => {
        // Open straight into the app, or into onboarding on first run.
        if (!isLoading) router.push(learnerStartPath(user));
    }, [isLoading, user, router]);

    return <AuthSkeleton />;
}

export default HomePage;
