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

/**
 * Makes sure the Learner row exists. Safe to run on every launch: an existing row (and anything the
 * Learner has since changed on it) is left alone. Also moves the id sequence past the Learner so a
 * later insert into `users` can never collide with it.
 */
/** Any Drizzle database: the desktop one, or the Website's Postgres connection. */
export interface LearnerDatabase {
    execute(query: SQL): PromiseLike<unknown>;
}

export async function ensureLearner(db: LearnerDatabase): Promise<void> {
    await db.execute(sql`
        insert into users (user_id, username, email)
        values (${LEARNER_ID}, ${learnerIdentity.username}, ${learnerIdentity.email})
        on conflict (user_id) do nothing
    `);
    await db.execute(sql`
        select setval(pg_get_serial_sequence('users', 'user_id'), greatest((select max(user_id) from users), ${LEARNER_ID}))
    `);
}
