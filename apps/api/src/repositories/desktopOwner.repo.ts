import { sql } from 'drizzle-orm';
import db from '@/libs/drizzleClient.lib';
import type { SanitizedUser } from '@/types/auth/sanitizedUser.type';

export const getDesktopOwner = async () => {
    const { rows } = await db.execute<Omit<SanitizedUser, 'roles' | 'permissions'>>(sql`
        SELECT u.user_id AS "userId", u.username, u.email, u.full_name AS "fullName",
            u.avatar_url AS "avatarUrl", u.is_new_user AS "isNewUser",
            u.has_completed_onboarding AS "hasCompletedOnboarding",
            u.created_at AS "createdAt", u.last_login_at AS "lastLoginAt"
        FROM public.desktop_owner AS owner
        INNER JOIN public.users AS u ON u.user_id = owner.user_id
        WHERE owner.singleton AND u.is_active IS TRUE
    `);
    return rows[0];
};
