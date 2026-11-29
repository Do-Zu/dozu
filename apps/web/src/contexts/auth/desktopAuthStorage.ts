import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import { getRequest } from '@/api/api';
import type { User } from '@/types/auth';

const ownerSchema = z.object({
    userId: z.number().int().positive(),
    username: z.string(),
    email: z.string(),
    fullName: z.string().nullable().transform(value => value ?? ''),
    avatarUrl: z.string(),
    roles: z.array(z.string()),
    permissions: z.array(z.string()),
    isNewUser: z.boolean(),
    hasCompletedOnboarding: z.boolean(),
    createdAt: z.string().nullable().optional().transform(value => value ?? undefined),
    lastLoginAt: z.string().nullable().optional().transform(value => value ?? undefined),
});

let owner: User | null = null;
const listeners = new Set<() => void>();

function setOwner(value: User) {
    owner = value;
    for (const notify of listeners) notify();
}

function subscribe(notify: () => void) {
    listeners.add(notify);
    return () => { listeners.delete(notify); };
}

export async function loadDesktopOwner(): Promise<void> {
    const { data } = await getRequest<unknown, unknown>('/desktop/session');
    setOwner({ ...ownerSchema.parse(data), isActive: true });
}

const updateUser = (updates: Partial<User>) => {
    if (owner) setOwner({
        ...owner, ...updates, userId: owner.userId, roles: owner.roles, permissions: owner.permissions,
        accessToken: undefined,
    });
};

const ignoreWebsiteAuth = () => {};

export function useDesktopAuthStorage() {
    const user = useSyncExternalStore(subscribe, () => owner, () => null);
    return {
        user,
        isLoggedIn: user !== null,
        isAuthenticated: user !== null,
        setAuthData: ignoreWebsiteAuth,
        clearAuthData: ignoreWebsiteAuth,
        updateUser,
        markOnboardingComplete: () => updateUser({ hasCompletedOnboarding: true, isNewUser: false }),
        updateLastLogin: () => updateUser({ lastLoginAt: new Date().toISOString() }),
    };
}
