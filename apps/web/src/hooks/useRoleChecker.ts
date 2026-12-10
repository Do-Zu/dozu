import { useMemo } from 'react';
import { useAuth } from '@/contexts/auth/AuthContext';

export function useRoleChecker() {
    const { hasRole } = useAuth();

    return useMemo(
        () => ({
            isAdmin: hasRole('admin'),
        }),
        [hasRole],
    );
}
