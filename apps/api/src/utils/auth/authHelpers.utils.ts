import { getUserRoles } from '@/repositories/auth.repo';
import { SanitizedUser } from '@/types/auth/sanitizedUser.type';
import { Request } from 'express';
import { getDateFormatted } from '../date';
import { UserLoginDataResponse } from '@/services/auth.service';
import { DecodedTokenPayload } from '@/types/auth/jwtPayload.type';
import { isDesktopMode } from '@/config/desktop.config';
import { LEARNER_ID } from '@/desktop/learner';

export const sanitizeUserObject = (userData: UserLoginDataResponse): SanitizedUser => {
    const returnData = {
        userId: userData.userId,
        username: userData.username,
        email: userData.email,
        fullName: userData.fullName,
        avatarUrl: userData.avatarUrl,
        isNewUser: userData.isNewUser,
        hasCompletedOnboarding: !!userData?.preferences && userData?.hasCompletedOnboarding,
        createdAt: userData?.createdAt ? getDateFormatted(userData?.createdAt) : null,
        lastLoginAt: userData?.lastLoginAt ? getDateFormatted(userData?.lastLoginAt) : null,
        permissions: [],
        roles: userData.roles,
        isActive: userData.isActive,
    } as SanitizedUser;

    return returnData;
};

export const getUserIdFromRequest = (req: Request): number => {
    const user = req.currentUser;
    // Desktop App: a route with no auth middleware still belongs to the one Learner.
    if (!user && isDesktopMode()) return LEARNER_ID;
    let { userId } = user as DecodedTokenPayload;
    userId = parseInt(userId as string);
    return userId;
};

export const getUserRolesFromRequest = async (req: Request): Promise<{ roleId: number; name: string }[]> => {
    // The Learner is a plain user; the desktop database has no roles tables to ask.
    if (isDesktopMode()) return [{ roleId: 0, name: 'user' }];
    const userId = getUserIdFromRequest(req);
    const userRoles = await getUserRoles(userId);
    return userRoles;
};

export const isTeacher = async (req: Request): Promise<boolean> => {
    const roles = await getUserRolesFromRequest(req);
    return roles.find(role => role.name === 'teacher') !== undefined;
};
