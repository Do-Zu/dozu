import { IFreeTime } from '@/services/schedule/schedule.types';

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/** One row per day of `DAYS`, one cell per hour. */
export type WeekGrid = boolean[][];
export type Cell = { day: number; hour: number };

const toTime = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

const toMinutes = (time: string) => {
    const [hour, minute] = time.split(':').map(Number);
    return hour * 60 + minute;
};

/** Only hours that lie wholly inside a slot are selected. */
export const toGrid = (freeTime?: IFreeTime | null): WeekGrid =>
    DAYS.map((day) =>
        HOURS.map((hour) =>
            (freeTime?.[day] ?? []).some(
                (slot) => toMinutes(slot.startTime) <= hour * 60 && toMinutes(slot.endTime) >= (hour + 1) * 60,
            ),
        ),
    );

/** Days with nothing selected are left out. */
export const toFreeTime = (grid: WeekGrid): IFreeTime => {
    const freeTime: IFreeTime = {};
    DAYS.forEach((day, index) => {
        const row = grid[index];
        const starts = HOURS.filter((hour) => row[hour] && !row[hour - 1]);
        const ends = HOURS.filter((hour) => row[hour] && !row[hour + 1]);
        if (starts.length) {
            freeTime[day] = starts.map((start, i) => ({ startTime: toTime(start), endTime: toTime(ends[i] + 1) }));
        }
    });
    return freeTime;
};

/** Sets every cell of the block spanned by two corners. */
export const paintBlock = (grid: WeekGrid, from: Cell, to: Cell, on: boolean): WeekGrid =>
    grid.map((row, day) =>
        row.map((value, hour) =>
            day >= Math.min(from.day, to.day) &&
            day <= Math.max(from.day, to.day) &&
            hour >= Math.min(from.hour, to.hour) &&
            hour <= Math.max(from.hour, to.hour)
                ? on
                : value,
        ),
    );

/** Selects the whole day, or clears it when it is already fully selected. */
export const toggleDay = (grid: WeekGrid, day: number): WeekGrid =>
    paintBlock(grid, { day, hour: 0 }, { day, hour: 23 }, !grid[day].every(Boolean));

export const countHours = (grid: WeekGrid) => grid.flat().filter(Boolean).length;
