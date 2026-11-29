import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readDesktopSessionConfig } from '@/config/desktopSession.config';
import { AuthenticationError, ServiceUnavailable } from '@/core/error';
import { getDesktopOwner } from '@/repositories/desktopOwner.repo';
import type { DecodedTokenPayload } from '@/types/auth/jwtPayload.type';

export const DESKTOP_SESSION_COOKIE = 'dozu_desktop_session';
const SESSION_IDLE_MS = 8 * 60 * 60 * 1000;

let claimed = false;
let session: { token: string; owner: DecodedTokenPayload; expiresAt: number } | undefined;

const matchesToken = (expected: string, candidate: unknown): boolean => {
    if (typeof candidate !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(candidate) || candidate.length !== 43) {
        return false;
    }
    return timingSafeEqual(Buffer.from(expected), Buffer.from(candidate));
};

export const issueDesktopOwnerSession = async (authorization: string | undefined) => {
    const { capability } = readDesktopSessionConfig();
    if (claimed || !authorization?.startsWith('Bearer ') || !matchesToken(capability, authorization.slice(7))) {
        throw new AuthenticationError('Desktop session bootstrap is unavailable');
    }

    claimed = true;
    const owner = await getDesktopOwner().catch(() => {
        claimed = false;
        throw new ServiceUnavailable('Local workspace owner could not be loaded');
    });
    if (!owner) {
        claimed = false;
        throw new ServiceUnavailable('Local workspace owner could not be loaded');
    }

    const token = randomBytes(32).toString('base64url');
    session = {
        token,
        owner: {
            userId: owner.userId,
            email: owner.email,
            username: owner.username,
            fullName: owner.fullName,
            user: { ...owner, roles: ['admin'], permissions: [] },
        },
        expiresAt: Date.now() + SESSION_IDLE_MS,
    };
    return token;
};

export const requireDesktopOwnerSession = (token: unknown): DecodedTokenPayload => {
    const current = session;
    if (!current || current.expiresAt <= Date.now() || !matchesToken(current.token, token)) {
        throw new AuthenticationError('Local workspace session is required');
    }
    current.expiresAt = Date.now() + SESSION_IDLE_MS;
    return current.owner;
};
