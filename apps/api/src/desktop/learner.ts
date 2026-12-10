import { sql, type SQL } from 'drizzle-orm';

/**
 * The Learner is the one person who owns a Desktop App installation (ADR 0001): no account, no sign-in.
 * Their row lives in `users` so every `user_id` column and repository query keeps working unchanged;
 * this is the id every record belongs to.
 */
export const LEARNER_ID = 1;

/** What the Local Service reports as `req.currentUser` in place of a decoded JWT. */
export interface CurrentUser {
    userId: number;
    username: string;
    email: string;
    fullName: string | null;
    role: 'user';
}

export const learnerIdentity: CurrentUser = {
    userId: LEARNER_ID,
    username: 'learner',
    email: 'learner@dozu.local',
    fullName: null,
    role: 'user',
};

/** Any Drizzle database: the desktop one, or the Website's Postgres connection. */
export interface LearnerDatabase {
    execute(query: SQL): PromiseLike<unknown>;
}

/**
 * The Learner's id, username or email is already taken by someone else's row (a Website Postgres that held
 * other people before ADR 0001). The Local Service stops rather than hand that person's data to the Learner.
 */
export class LearnerConflictError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'LearnerConflictError';
    }
}

interface UserKey {
    user_id: number;
    username: string;
    email: string;
}

const rowsOf = (result: unknown): UserKey[] => {
    const rows = (result as { rows?: UserKey[] } | null | undefined)?.rows;
    return Array.isArray(rows) ? rows : [];
};

/**
 * Makes sure the Learner row exists. Safe to run on every launch: the Learner's own row (and anything they
 * have since changed on it) is left alone. Also moves the id sequence past the Learner so a later insert into
 * `users` can never collide with it.
 *
 * A row that is not the Learner's is never reused: if `user_id` 1 belongs to another person, or another
 * person's row already holds the Learner's username or email, this throws LearnerConflictError. The Learner's
 * row is recognised by its fixed username and email, which nothing in the API lets them change.
 */
export async function ensureLearner(db: LearnerDatabase): Promise<void> {
    const found = rowsOf(
        await db.execute(sql`
            select user_id, username, email from users
            where user_id = ${LEARNER_ID} or username = ${learnerIdentity.username} or email = ${learnerIdentity.email}
        `)
    );

    const isLearner = (row: UserKey) =>
        row.user_id === LEARNER_ID && row.username === learnerIdentity.username && row.email === learnerIdentity.email;

    const owner = found.find(row => row.user_id === LEARNER_ID);
    if (owner && !isLearner(owner)) {
        throw new LearnerConflictError(
            `users.user_id ${LEARNER_ID} already belongs to "${owner.username}", not to the Learner. ` +
                'Use an empty database, or move that user to another id, before starting the Local Service.'
        );
    }
    const squatter = found.find(row => row.user_id !== LEARNER_ID);
    if (squatter) {
        throw new LearnerConflictError(
            `users.user_id ${squatter.user_id} ("${squatter.username}") already uses the Learner's username or email. ` +
                'Use an empty database, or rename that user, before starting the Local Service.'
        );
    }

    if (!owner) {
        await db.execute(sql`
            insert into users (user_id, username, email)
            values (${LEARNER_ID}, ${learnerIdentity.username}, ${learnerIdentity.email})
            on conflict (user_id) do nothing
        `);
    }
    await db.execute(sql`
        select setval(pg_get_serial_sequence('users', 'user_id'), greatest((select max(user_id) from users), ${LEARNER_ID}))
    `);
}
