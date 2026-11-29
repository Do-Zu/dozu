import { addDays, differenceInCalendarDays, format, isValid, parseISO } from 'date-fns';
import { BadRequest } from '@/core/error';
import { saveDesktopScheduleDays } from '@/repositories/schedule/desktopSchedule.repo';
import { getDateFormattedWithTimeZone } from '@/utils/date';
import type { IItemScheduleGenerated } from './types/schedule.index';

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

const calendarDate = (value: Date | string, timezone: string) => {
    if (typeof value !== 'string' && !(value instanceof Date)) throw new BadRequest('Invalid schedule date');
    const date = typeof value === 'string' ? parseISO(value) : value;
    if (!isValid(date)) throw new BadRequest('Invalid schedule date');
    return typeof value === 'string' && CALENDAR_DATE.test(value) ? value : getDateFormattedWithTimeZone(date, timezone);
};

export const desktopScheduleRange = (fromDate: Date | string, toDate: Date | string, timezone: string) => {
    const start = calendarDate(fromDate, timezone);
    const end = calendarDate(toDate, timezone);
    const first = parseISO(start);
    const count = differenceInCalendarDays(parseISO(end), first) + 1;
    if (count < 1 || count > 366) throw new BadRequest('Schedule range must contain one to 366 days');
    return { start, end, endExclusive: format(addDays(first, count), 'yyyy-MM-dd'), count };
};

const readSlot = (value: unknown, day: string, timezone: string): IItemScheduleGenerated => {
    if (!value || typeof value !== 'object') throw new BadRequest('Invalid schedule slot');
    const { topicId, priority, startTime, endTime, title, description, type, amountItem } = value as IItemScheduleGenerated;
    const start = typeof startTime === 'string' ? parseISO(startTime) : new Date(NaN);
    const end = typeof endTime === 'string' ? parseISO(endTime) : new Date(NaN);
    if (!Number.isInteger(topicId) || topicId < 1 || topicId > 2147483647 || !Number.isFinite(priority)
        || !Number.isSafeInteger(amountItem) || amountItem < 1 || !type || typeof type !== 'string'
        || (title !== null && typeof title !== 'string') || (description !== null && typeof description !== 'string')
        || !isValid(start) || !isValid(end) || end <= start || calendarDate(start, timezone) !== day) {
        throw new BadRequest('Invalid schedule slot');
    }
    return { topicId, priority, startTime: start.toISOString(), endTime: end.toISOString(), title, description, type, amountItem };
};

export const updateDesktopSchedule = async (
    ownerId: number, fromDate: Date | string, toDate: Date | string, timezone: string, updates: unknown,
) => {
    const { start, count } = desktopScheduleRange(fromDate, toDate, timezone);
    const input = (updates as { schedules?: unknown } | undefined)?.schedules;
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequest('Schedule days are required');

    const first = parseISO(start);
    const schedules: Record<string, IItemScheduleGenerated[]> = Object.fromEntries(
        Array.from({ length: count }, (_, index) => [format(addDays(first, index), 'yyyy-MM-dd'), []]),
    );
    for (const [day, slots] of Object.entries(input)) {
        if (!Object.hasOwn(schedules, day) || !Array.isArray(slots)) throw new BadRequest('Invalid schedule day');
        schedules[day] = slots.map(slot => readSlot(slot, day, timezone));
    }
    await saveDesktopScheduleDays(ownerId, schedules);
    return { schedules };
};
