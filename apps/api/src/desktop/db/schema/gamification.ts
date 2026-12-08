import { pgTable, serial, integer, varchar, timestamp, text, boolean, unique } from 'drizzle-orm/pg-core';
import { usersTable } from '@/models/user.model';
import { achievementTable } from '@/models/gamification/achievement.model';

/**
 * Desktop gamification tables. On the Website these are scoped per class (`class_id NOT NULL`);
 * the Desktop App has no classes, so each table is scoped to the Learner alone.
 */
export { achievementTable };

export const pointsTable = pgTable(
    'points',
    {
        pointsId: serial('points_id').primaryKey(),
        userId: integer('user_id')
            .notNull()
            .references(() => usersTable.userId, { onDelete: 'cascade' }),
        totalPoints: integer('total_points').notNull().default(0),
        availablePoints: integer('available_points').notNull().default(0),
        lifetimePoints: integer('lifetime_points').notNull().default(0),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
    },
    t => ({ uniquePointsPerUser: unique('ux_points_user').on(t.userId) })
);

export const pointTransactionTable = pgTable('point_transactions', {
    transactionId: serial('transaction_id').primaryKey(),
    userId: integer('user_id')
        .notNull()
        .references(() => usersTable.userId, { onDelete: 'cascade' }),
    points: integer('points').notNull(),
    type: varchar('type', { length: 50 }).notNull(),
    description: text('description'),
    relatedId: integer('related_id'),
    relatedType: varchar('related_type', { length: 50 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const streakEventsTable = pgTable(
    'streak_events',
    {
        id: serial('id').primaryKey(),
        userId: integer('user_id')
            .notNull()
            .references(() => usersTable.userId, { onDelete: 'cascade' }),
        eventDate: timestamp('event_date', { withTimezone: true }).notNull(),
        eventType: varchar('event_type', { length: 50 }).notNull(),
        pointsAwarded: integer('points_awarded').notNull().default(0),
        streakCount: integer('streak_count').notNull(),
        isProcessed: boolean('is_processed').notNull().default(false),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    },
    t => ({ uniqueUserDate: unique('streak_events_user_id_event_date_unique').on(t.userId, t.eventDate) })
);

export const userAchievementTable = pgTable(
    'user_achievements',
    {
        userAchievementId: serial('user_achievement_id').primaryKey(),
        userId: integer('user_id')
            .notNull()
            .references(() => usersTable.userId, { onDelete: 'cascade' }),
        achievementId: integer('achievement_id')
            .notNull()
            .references(() => achievementTable.achievementId, { onDelete: 'cascade' }),
        earnedAt: timestamp('earned_at', { withTimezone: true }).defaultNow(),
        progress: integer('progress').notNull().default(0),
    },
    t => ({ uniqueAchievementPerUser: unique('ux_user_achievement').on(t.userId, t.achievementId) })
);
