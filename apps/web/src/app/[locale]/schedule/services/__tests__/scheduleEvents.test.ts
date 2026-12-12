/* eslint-disable @typescript-eslint/naming-convention -- days are the keys of the API payload */
import { describe, expect, it } from 'vitest';

import { toBatchUpdate, toCalendarEvents } from '../scheduleEvents';

const session = (day: string) => ({
    topicId: 3,
    priority: 0.5,
    startTime: `${day}T07:00:00`,
    endTime: `${day}T07:30:00`,
    title: 'Spanish',
    description: null,
    type: 'flashcard',
    amountItem: 12,
});

describe('schedule events', () => {
    const events = toCalendarEvents({ '2027-03-02': [session('2027-03-02')], '2027-03-04': [session('2027-03-04')] });

    it('gives the same topic on two days two ids', () => {
        expect(new Set(events.map((event) => event.id)).size).toBe(2);
    });

    it('saves every session of the Monday-to-Sunday week the events are in, as they were generated', () => {
        const moved = { ...events[0], start: new Date('2027-03-07T15:00:00'), end: new Date('2027-03-07T15:30:00') };

        const request = toBatchUpdate([moved, events[1]]);

        expect(request.fromDate).toEqual(new Date('2027-03-01T00:00:00'));
        expect(request.toDate).toEqual(new Date('2027-03-07T00:00:00'));
        expect(Object.keys(request.updates.schedules).sort()).toEqual(['2027-03-04', '2027-03-07']);
        expect(request.updates.schedules['2027-03-07']).toEqual([
            {
                ...session('2027-03-07'),
                startTime: moved.start,
                endTime: moved.end,
            },
        ]);
    });
});
