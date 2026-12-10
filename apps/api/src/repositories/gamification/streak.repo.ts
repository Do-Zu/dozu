import { db } from '@/libs/drizzleClient.lib';
import { usersTable } from '@/models/user.model';
import { streakEventsTable } from '@/models/gamification/streak-events.model';
import { pointsTable, pointTransactionTable } from '@/models/gamification/points.model';
import { eq, and, sql, gte } from 'drizzle-orm';

export interface StreakData {
  userId: number;
  currentStreak: number;
  longestStreak: number;
  lastStudyDate?: Date | null;
  streakFreezeUsed: boolean | null;
  streakFreezeCount: number;
}

export class StreakRepository {
  
  async getUserStreak(userId: number): Promise<StreakData | null> {
    const result = await db()
      .select({
        userId: usersTable.userId,
        currentStreak: usersTable.currentStreak,
        longestStreak: usersTable.longestStreak,
        lastStudyDate: usersTable.lastStudyDate,
        streakFreezeUsed: usersTable.streakFreezeUsed,
        streakFreezeCount: usersTable.streakFreezeCount,
      })
      .from(usersTable)
      .where(eq(usersTable.userId, userId))
      .limit(1);
    
    return result[0] || null;
  }

  async updateStreak(userId: number, data: Partial<Omit<StreakData, 'userId'>>): Promise<StreakData> {
    const result = await db()
      .update(usersTable)
      .set({
        ...(data as object),
        updatedAt: new Date(),
      })
      .where(eq(usersTable.userId, userId))
      .returning({
        userId: usersTable.userId,
        currentStreak: usersTable.currentStreak,
        longestStreak: usersTable.longestStreak,
        lastStudyDate: usersTable.lastStudyDate,
        streakFreezeUsed: usersTable.streakFreezeUsed,
        streakFreezeCount: usersTable.streakFreezeCount,
      });
    
    return result[0];
  }

  async initializeStreak(userId: number): Promise<StreakData> {
    const result = await db()
      .update(usersTable)
      .set({
        ...this.getDefaultStreak(),
        updatedAt: new Date(),
      })
      .where(eq(usersTable.userId, userId))
      .returning({
        userId: usersTable.userId,
        currentStreak: usersTable.currentStreak,
        longestStreak: usersTable.longestStreak,
        lastStudyDate: usersTable.lastStudyDate,
        streakFreezeUsed: usersTable.streakFreezeUsed,
        streakFreezeCount: usersTable.streakFreezeCount,
      });
    
    return result[0];
  }

  /**
   * Helper: Check if streak event already exists for today
   */
  private async hasEventToday(
    tx: any,
    userId: number,
    eventDate: Date
  ): Promise<boolean> {
    const conditions = [
      eq(streakEventsTable.userId, userId),
      sql`${streakEventsTable.eventDate} >= ${eventDate}`,
      sql`${streakEventsTable.eventDate} < ${new Date(eventDate.getTime() + 24 * 60 * 60 * 1000)}`
    ];

    const hasEvent = await tx
      .select({ id: streakEventsTable.id })
      .from(streakEventsTable)
      .where(and(...conditions))
      .limit(1);

    return hasEvent.length > 0;
  }

  /**
   * Helper: Get default streak values
   */
  private getDefaultStreak() {
    return {
      currentStreak: 0,
      longestStreak: 0,
      lastStudyDate: null,
      streakFreezeUsed: false,
      streakFreezeCount: 0,
    };
  }

  /**
   * Helper: Prepare streak update data
   */
  private prepareStreakUpdateData(
    newStreakCount: number,
    longestStreak: number,
    eventDate: Date,
    useFreeze: boolean,
    currentFreezeCount: number
  ) {
    const updateData: any = {
      currentStreak: newStreakCount,
      longestStreak: Math.max(newStreakCount, longestStreak),
      lastStudyDate: eventDate,
      updatedAt: new Date(),
    };

    if (useFreeze) {
      updateData.streakFreezeUsed = true;
      updateData.streakFreezeCount = Math.max(0, currentFreezeCount - 1);
    } else {
      updateData.streakFreezeUsed = false;
    }

    return updateData;
  }

  /**
   * Create a streak event record for idempotency
   */
  async createStreakEvent(
    userId: number,
    eventDate: Date, 
    eventType: string, 
    pointsAwarded: number, 
    streakCount: number
  ): Promise<void> {
    await db().insert(streakEventsTable).values({
      userId,
      eventDate,
      eventType,
      pointsAwarded,
      streakCount,
      isProcessed: true,
    });
  }

  /**
   * Atomically purchase streak freeze with points spending
   */
  async atomicBuyStreakFreeze(
    userId: number,
    cost: number,
    freezeAmount: number = 1
  ): Promise<{
    success: boolean;
    streakFreezeCount: number;
    message: string;
  }> {
    return await db().transaction(async (tx) => {
      // First, spend points atomically with balance check
      const updatedPoints = await tx
        .update(pointsTable)
        .set({
          availablePoints: sql`${pointsTable.availablePoints} - ${cost}`,
          updatedAt: new Date(),
        })
        .where(and(
          eq(pointsTable.userId, userId),
          gte(pointsTable.availablePoints, cost)
        ))
        .returning();

      if (updatedPoints.length === 0) {
        throw new Error('Insufficient points');
      }

      // Record points transaction
      await tx
        .insert(pointTransactionTable)
        .values({
          userId,
          points: -cost, // Negative for spending
          type: 'streak_freeze_purchase',
          description: 'Purchased streak freeze',
        });

      // The streak lives on the user's row: add the freeze there
      const [updated] = await tx
        .update(usersTable)
        .set({
          streakFreezeCount: sql`${usersTable.streakFreezeCount} + ${freezeAmount}`,
          updatedAt: new Date(),
        })
        .where(eq(usersTable.userId, userId))
        .returning({ streakFreezeCount: usersTable.streakFreezeCount });

      if (!updated) {
        throw new Error('User not found');
      }
      const newFreezeCount = updated.streakFreezeCount;

      return {
        success: true,
        streakFreezeCount: newFreezeCount,
        message: `Successfully purchased ${freezeAmount} streak freeze(s)`,
      };
    });
  }

  /**
   * Atomically update streak with proper locking and idempotency
   */
  async atomicStreakUpdate(
    userId: number,
    eventDate: Date,
    eventType: 'streak_continued' | 'streak_broken' | 'streak_restarted' | 'freeze_used',
    pointsAwarded: number,
    newStreakCount: number,
    useFreeze: boolean = false
  ): Promise<{
    success: boolean;
    currentStreak: number;
    longestStreak: number;
    streakFreezeCount: number;
    message: string;
  }> {
    return await db().transaction(async (tx) => {
      // Check if event already processed today
      if (await this.hasEventToday(tx, userId, eventDate)) {
        // Event already processed, return current state
        const currentStreak = await tx
          .select({
            currentStreak: usersTable.currentStreak,
            longestStreak: usersTable.longestStreak,
            streakFreezeCount: usersTable.streakFreezeCount,
          })
          .from(usersTable)
          .where(eq(usersTable.userId, userId))
          .limit(1);

        return {
          success: false,
          currentStreak: currentStreak[0]?.currentStreak || 0,
          longestStreak: currentStreak[0]?.longestStreak || 0,
          streakFreezeCount: currentStreak[0]?.streakFreezeCount || 0,
          message: 'Streak already updated today',
        };
      }

      // Get current streak data with row-level locking
      const currentStreak = await tx
        .select({
          currentStreak: usersTable.currentStreak,
          longestStreak: usersTable.longestStreak,
          lastStudyDate: usersTable.lastStudyDate,
          streakFreezeUsed: usersTable.streakFreezeUsed,
          streakFreezeCount: usersTable.streakFreezeCount,
        })
        .from(usersTable)
        .where(eq(usersTable.userId, userId))
        .for('update')
        .limit(1);

      if (currentStreak.length === 0) {
        throw new Error('User not found');
      }

      const streak = currentStreak[0];
      const updateData = this.prepareStreakUpdateData(
        newStreakCount,
        streak.longestStreak,
        eventDate,
        useFreeze,
        streak.streakFreezeCount
      );

      // Update streak atomically
      const updatedStreak = await tx
        .update(usersTable)
        .set(updateData)
        .where(eq(usersTable.userId, userId))
        .returning({
          currentStreak: usersTable.currentStreak,
          longestStreak: usersTable.longestStreak,
          streakFreezeCount: usersTable.streakFreezeCount,
        });

      // Create streak event for idempotency
      await tx.insert(streakEventsTable).values({
        userId,
        eventDate,
        eventType,
        pointsAwarded,
        streakCount: newStreakCount,
        isProcessed: true,
      });

      return {
        success: true,
        currentStreak: updatedStreak[0].currentStreak,
        longestStreak: updatedStreak[0].longestStreak,
        streakFreezeCount: updatedStreak[0].streakFreezeCount,
        message: 'Streak updated successfully',
      };
    });
  }
}
