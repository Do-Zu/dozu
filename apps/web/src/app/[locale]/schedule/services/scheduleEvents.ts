import { addDays, format, isSameWeek, startOfWeek } from 'date-fns';

import type { CalendarEvent } from '@/components/ui/full-calendar';
import type { IBatchUpdateRequest, IItemScheduleGenerated } from '@/types/schedule';
import type { ScheduleData } from '../types/schedule.type';

/** The calendar's events for a generated (or saved) week. Ids are unique across the week, so a drag moves one session. */
export const toCalendarEvents = (schedules: ScheduleData['schedules']): CalendarEvent[] =>
    Object.entries(schedules).flatMap(([day, sessions]) =>
        sessions.map((session, index) => ({
            id: `${day}:${session.topicId}:${session.type}:${index}`,
            type: session.type,
            topicId: session.topicId,
            start: new Date(session.startTime),
            end: new Date(session.endTime),
            title: session.title,
            description: session.description,
            priority: session.priority,
            amountItem: session.amountItem,
            color: 'blue' as const,
        })),
    );

/**
 * The request that saves the week: every session of it, because what is sent replaces what was saved for the week.
 * The week is the one the events are in (the calendar holds one week at a time, whichever day it is showing).
 */
export const toBatchUpdate = (events: CalendarEvent[]): IBatchUpdateRequest => {
    const fromDate = startOfWeek(events[0].start, { weekStartsOn: 1 });
    const schedules: Record<string, IItemScheduleGenerated[]> = {};

    events.forEach((event) => {
        (schedules[format(event.start, 'yyyy-MM-dd')] ??= []).push({
            topicId: event.topicId,
            priority: event.priority ?? 0,
            startTime: event.start,
            endTime: event.end,
            title: event.title,
            description: event.description ?? null,
            type: event.type ?? 'flashcard',
            amountItem: event.amountItem ?? 1,
        });
    });

    return { fromDate, toDate: addDays(fromDate, 6), updates: { schedules } };
};

/**
 * What moving the calendar from `shown` to `target` takes. It holds one week at a time, so a day of another week (or
 * `reload`) means loading it, in day view as in week view. Loading replaces the events, so never over unsaved changes.
 */
export const calendarMove = (
    shown: Date,
    target: Date,
    { hasUnsavedChanges, reload = false }: { hasUnsavedChanges: boolean; reload?: boolean },
): 'show' | 'load' | 'blocked' => {
    if (!reload && isSameWeek(shown, target, { weekStartsOn: 1 })) return 'show';
    return hasUnsavedChanges ? 'blocked' : 'load';
};
