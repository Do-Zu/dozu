import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/desktop/db/schema';

export type DesktopSchema = typeof schema;
export type DesktopDb = PgliteDatabase<DesktopSchema>;

/**
 * Where the migration files live. Next to this file when run from source or from `dist`;
 * a bundled or packaged build must pass `migrationsFolder` to openDesktopDatabase explicitly.
 */
export const DESKTOP_MIGRATIONS_FOLDER = path.resolve(__dirname, 'migrations');

/** Folder under DOZU_DATA_DIR that holds the PGlite database files. */
export const DESKTOP_DATABASE_DIRNAME = 'database';

export class DesktopDatabaseMigrationError extends Error {
    constructor(message: string, options?: { cause?: unknown }) {
        super(message, options);
        this.name = 'DesktopDatabaseMigrationError';
    }
}

export interface DesktopDatabase {
    db: DesktopDb;
    /** The PGlite instance, for raw SQL and for closing. */
    client: PGlite;
    close(): Promise<void>;
}

export interface OpenDesktopDatabaseOptions {
    /** Absolute per-user data directory (DOZU_DATA_DIR). */
    dataDir: string;
    migrationsFolder?: string;
}

const rootMessage = (error: unknown): string => {
    const cause = (error as { cause?: unknown })?.cause;
    if (cause) return rootMessage(cause);
    return error instanceof Error ? error.message : String(error);
};

/**
 * Opens (creating on first launch) the Learner's PGlite database in `<dataDir>/database`
 * and applies every pending migration. Call once per launch, in the Local Service process
 * only (ADR 0008: PGlite has no locking, and it is a single connection, so no transaction
 * may span an LLM call or other long work).
 *
 * Drizzle applies all pending migrations in one transaction, so a failing migration leaves
 * the database exactly as it was; the error then says so.
 */
export async function openDesktopDatabase(options: OpenDesktopDatabaseOptions): Promise<DesktopDatabase> {
    const { dataDir, migrationsFolder = DESKTOP_MIGRATIONS_FOLDER } = options;
    if (!path.isAbsolute(dataDir)) {
        throw new Error('DOZU_DATA_DIR must be an absolute writable directory');
    }

    const databaseDir = path.join(dataDir, DESKTOP_DATABASE_DIRNAME);
    fs.mkdirSync(databaseDir, { recursive: true });

    const client = await PGlite.create({ dataDir: databaseDir, extensions: { vector } });
    try {
        await client.exec('CREATE EXTENSION IF NOT EXISTS vector');
        const db = drizzle(client, { schema });
        try {
            await migrate(db, { migrationsFolder });
        } catch (error) {
            throw new DesktopDatabaseMigrationError(
                `Dozu could not update its database. The update runs as a single step that is undone on ` +
                    `failure, so your data should be as it was before this launch. ` +
                    `Details: ${rootMessage(error)}`,
                { cause: error }
            );
        }
        return { db, client, close: () => client.close() };
    } catch (error) {
        await client.close().catch(() => undefined);
        throw error;
    }
}
