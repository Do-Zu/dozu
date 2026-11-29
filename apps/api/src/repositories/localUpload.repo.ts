import { and, eq } from 'drizzle-orm';
import db from '@/libs/drizzleClient.lib';
import { localUploadTable } from '@/models/localUpload.model';

export const insertLocalUpload = async (upload: typeof localUploadTable.$inferInsert) => {
    const [insertedUpload] = await db.insert(localUploadTable).values(upload).returning();
    return insertedUpload;
};

export const findOwnedLocalUpload = async (ownerId: number, fileId: string) => {
    const [upload] = await db.select().from(localUploadTable).where(
        and(eq(localUploadTable.ownerId, ownerId), eq(localUploadTable.fileId, fileId)),
    );
    return upload;
};
