import { asc, eq, ne, and } from 'drizzle-orm';
import { db } from '@/libs/drizzleClient.lib';
import { providerConnectionsTable } from '@/models/providerConnection.model';
import type { TypeInsertProviderConnection, TypeSelectProviderConnection } from '@/models/providerConnection.model';

/** One stored connection. Holds no secret: the key lives in the Desktop App (ADR 0010). */
export type ProviderConnectionRow = TypeSelectProviderConnection;

/**
 * What a new connection needs. `isDefault` is for the very first connection; use `setDefault` to move the default.
 * `id` is given when the caller must know it before the row exists (its secret is stored under that id first).
 */
export type NewProviderConnection = Pick<TypeInsertProviderConnection, 'kind' | 'label' | 'baseUrl' | 'authType'> &
    Partial<Pick<TypeInsertProviderConnection, 'id' | 'selectedModel' | 'isDefault'>>;

/** The fields the Learner may edit afterwards. A field left out is kept. */
export type ProviderConnectionPatch = Partial<
    Pick<TypeInsertProviderConnection, 'label' | 'baseUrl' | 'authType' | 'selectedModel'>
>;

/** The seam the resolver and the service depend on, so a test can hand them a fake. */
export interface ProviderConnectionRepo {
    /** Oldest first. */
    list(): Promise<ProviderConnectionRow[]>;
    getById(id: string): Promise<ProviderConnectionRow | undefined>;
    getDefault(): Promise<ProviderConnectionRow | undefined>;
    insert(values: NewProviderConnection): Promise<ProviderConnectionRow>;
    update(id: string, patch: ProviderConnectionPatch): Promise<ProviderConnectionRow | undefined>;
    /** True when a row was deleted. Does not move the default: call `promoteNextDefault` after. */
    remove(id: string): Promise<boolean>;
    /** Makes this connection the default (and sets its model when one is given). Undefined when it does not exist. */
    setDefault(id: string, selectedModel?: string): Promise<ProviderConnectionRow | undefined>;
    /** When connections remain but none is the default (the default was removed), the oldest becomes it. */
    promoteNextDefault(): Promise<ProviderConnectionRow | undefined>;
}

export const listProviderConnections = async (): Promise<ProviderConnectionRow[]> =>
    db().select().from(providerConnectionsTable).orderBy(asc(providerConnectionsTable.createdAt));

export const getProviderConnectionById = async (id: string): Promise<ProviderConnectionRow | undefined> => {
    const [row] = await db().select().from(providerConnectionsTable).where(eq(providerConnectionsTable.id, id));
    return row;
};

export const getDefaultProviderConnection = async (): Promise<ProviderConnectionRow | undefined> => {
    const [row] = await db().select().from(providerConnectionsTable).where(eq(providerConnectionsTable.isDefault, true));
    return row;
};

export const insertProviderConnection = async (values: NewProviderConnection): Promise<ProviderConnectionRow> => {
    const [row] = await db().insert(providerConnectionsTable).values(values).returning();
    return row;
};

export const updateProviderConnection = async (
    id: string,
    patch: ProviderConnectionPatch
): Promise<ProviderConnectionRow | undefined> => {
    const [row] = await db()
        .update(providerConnectionsTable)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(providerConnectionsTable.id, id))
        .returning();
    return row;
};

export const removeProviderConnection = async (id: string): Promise<boolean> => {
    const removed = await db()
        .delete(providerConnectionsTable)
        .where(eq(providerConnectionsTable.id, id))
        .returning({ id: providerConnectionsTable.id });
    return removed.length > 0;
};

/**
 * Two short statements in one transaction: the old default is cleared first because the unique index allows only
 * one default row at any moment. No Provider call and no secret read happens inside it.
 */
export const setDefaultProviderConnection = async (
    id: string,
    selectedModel?: string
): Promise<ProviderConnectionRow | undefined> =>
    db().transaction(async tx => {
        const [existing] = await tx.select().from(providerConnectionsTable).where(eq(providerConnectionsTable.id, id));
        if (!existing) return undefined;

        await tx
            .update(providerConnectionsTable)
            .set({ isDefault: false, updatedAt: new Date() })
            .where(and(eq(providerConnectionsTable.isDefault, true), ne(providerConnectionsTable.id, id)));
        const [row] = await tx
            .update(providerConnectionsTable)
            .set({ isDefault: true, updatedAt: new Date(), ...(selectedModel === undefined ? {} : { selectedModel }) })
            .where(eq(providerConnectionsTable.id, id))
            .returning();
        return row;
    });

export const promoteNextProviderConnection = async (): Promise<ProviderConnectionRow | undefined> => {
    const current = await getDefaultProviderConnection();
    if (current) return current;
    const [oldest] = await listProviderConnections();
    return oldest ? setDefaultProviderConnection(oldest.id) : undefined;
};

export const providerConnectionRepo: ProviderConnectionRepo = {
    list: listProviderConnections,
    getById: getProviderConnectionById,
    getDefault: getDefaultProviderConnection,
    insert: insertProviderConnection,
    update: updateProviderConnection,
    remove: removeProviderConnection,
    setDefault: setDefaultProviderConnection,
    promoteNextDefault: promoteNextProviderConnection,
};
