import { sql } from 'drizzle-orm';
import { boolean, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import type { ProviderAuthType, ProviderKind } from '@/ai/types';

/**
 * One Provider Connection the Learner set up (ADR 0003): which Provider, where it lives, and which model they chose.
 * Never a secret: the key or sign-in token lives in the Desktop App's OS-encrypted store and is fetched from the main
 * process on demand (ADR 0010). There is no user column, the Learner owns every row.
 *
 * `kind` is a plain string, not a database enum, so a new kind (#80, #81) needs no migration. `auth_type` is
 * 'api-key' | 'none' | 'oauth'.
 */
export const providerConnectionsTable = pgTable(
    'provider_connections',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        kind: varchar('kind', { length: 32 }).$type<ProviderKind>().notNull(),
        label: varchar('label', { length: 100 }).notNull(),
        baseUrl: text('base_url'),
        authType: varchar('auth_type', { length: 16 }).$type<ProviderAuthType>().notNull().default('none'),
        selectedModel: text('selected_model'),
        isDefault: boolean('is_default').notNull().default(false),
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    },
    table => ({
        // At most one default connection: the index covers only the rows where is_default is true.
        oneDefault: uniqueIndex('provider_connections_one_default')
            .on(table.isDefault)
            .where(sql`${table.isDefault}`),
    })
);

export type TypeSelectProviderConnection = typeof providerConnectionsTable.$inferSelect;
export type TypeInsertProviderConnection = typeof providerConnectionsTable.$inferInsert;
