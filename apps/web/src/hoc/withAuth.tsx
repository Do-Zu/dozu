import LoadingPage from '@/app/loading';
import { useAuth } from '@/contexts/auth/AuthContext';
import { ROUTES } from '@/utils/constants/routes';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

interface WithAuthOptions {
    requiredRole?: string;
    requiredPermission?: string;
}

/** Holds a page back until the Learner is known, and sends them home from pages that need a role they lack. */
export function withAuth<P extends object>(Component: React.ComponentType<P>, options: WithAuthOptions = {}) {
    return function AuthenticatedComponent(props: P) {
        const { hasRole, hasPermission, isLoading } = useAuth();
        const router = useRouter();

        const { requiredRole, requiredPermission } = options;
        const hasAccess =
            (!requiredRole || hasRole(requiredRole)) && (!requiredPermission || hasPermission(requiredPermission));

        useEffect(() => {
            if (!isLoading && !hasAccess) router.push(ROUTES.HOME);
        }, [isLoading, hasAccess, router]);

        if (isLoading) return <LoadingPage />;
        if (!hasAccess) return null;

        return <Component {...props} />;
    };
}
