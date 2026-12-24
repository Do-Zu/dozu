import { useMemo, useState, useCallback } from 'react';
import { cn } from '@/lib/utils';
import { addDays, isToday, setHours, startOfWeek, format } from 'date-fns';

import { useCalendar, CalendarEvent } from '../ui/full-calendar';
import DayEventsContainer from './DayEventsContainer';
import EventGroup from './EventGroup';
import TimeTable from './TimeTable';
import {
    DndContext,
    DragOverlay,
    closestCorners,
    PointerSensor,
    useSensor,
    useSensors,
    DragEndEvent,
    DragStartEvent,
} from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import EventCard from './EventCard';

const CalendarWeekView = () => {
    const { view, date, locale, events, setEvents } = useCalendar();
    const [activeEvent, setActiveEvent] = useState<CalendarEvent | null>(null);

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 8,
            },
        }),
    );

    const weekDates = useMemo(() => {
        const start = startOfWeek(date, { weekStartsOn: 1 });
        const weekDates = [];

        for (let i = 0; i < 7; i++) {
            const day = addDays(start, i);
            const hours = [...Array(24)].map((_, i) => setHours(day, i));
            weekDates.push(hours);
        }

        return weekDates;
    }, [date]);

    const headerDays = useMemo(() => {
        const daysOfWeek = [];
        for (let i = 0; i < 7; i++) {
            const result = addDays(startOfWeek(date, { weekStartsOn: 1 }), i);
            daysOfWeek.push(result);
        }
        return daysOfWeek;
    }, [date]);

    const handleDragStart = useCallback(
        (event: DragStartEvent) => {
            const { active } = event;
            const activeEvent = events.find((e) => e.id === active.id);
            if (activeEvent) {
                setActiveEvent(activeEvent);
            }
        },
        [events],
    );

    const handleDragEnd = useCallback(
        (event: DragEndEvent) => {
            const { active, over } = event;
            setActiveEvent(null);

            if (!over) return;

            const activeEvent = events.find((e) => e.id === active.id);
            if (!activeEvent) return;

            // Handle drop on time slot
            if (over.data.current?.type === 'timeslot') {
                const newStartTime = over.data.current.hour;
                const eventDuration = activeEvent.end.getTime() - activeEvent.start.getTime();
                const newEndTime = new Date(newStartTime.getTime() + eventDuration);

                const updatedEvent = {
                    ...activeEvent,
                    start: newStartTime,
                    end: newEndTime,
                };

                setEvents(events.map((e) => (e.id === active.id ? updatedEvent : e)));
                return;
            }

            // Handle reordering within the same container
            const activeIndex = events.findIndex((e) => e.id === active.id);
            const overIndex = events.findIndex((e) => e.id === over.id);

            if (activeIndex !== -1 && overIndex !== -1 && activeIndex !== overIndex) {
                setEvents(arrayMove(events, activeIndex, overIndex));
            }
        },
        [events, setEvents],
    );

    const handleEventChange = useCallback(
        (updatedEvent: CalendarEvent) => {
            setEvents(events.map((e) => (e.id === updatedEvent.id ? updatedEvent : e)));
        },
        [events, setEvents],
    );

    if (view !== 'week') return null;

    return (
        <>
            <DndContext
                sensors={sensors}
                collisionDetection={closestCorners}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
            >
                <div className="relative flex h-full flex-col overflow-auto">
                    <div className="sticky top-0 mb-3 flex border-b bg-card">
                        <div className="w-12"></div>
                        {headerDays.map((date, i) => (
                            <div
                                key={date.toString()}
                                className={cn(
                                    'text-center flex-1 gap-1 pb-2 text-sm text-muted-foreground flex items-center justify-center',
                                    [0, 6].includes(i) && 'text-muted-foreground/50',
                                )}
                            >
                                {format(date, 'E', { locale })}
                                <span
                                    className={cn(
                                        'h-6 grid place-content-center',
                                        isToday(date) && 'bg-primary text-primary-foreground rounded-full size-6',
                                    )}
                                >
                                    {format(date, 'd')}
                                </span>
                            </div>
                        ))}
                    </div>
                    <div className="flex flex-1">
                        <div className="w-fit">
                            <TimeTable />
                        </div>
                        <div className="grid flex-1 grid-cols-7">
                            {weekDates.map((hours, i) => {
                                const dayDate = hours[0]; // First hour of the day represents the day
                                return (
                                    <div
                                        className={cn(
                                            'h-full text-sm text-muted-foreground border-l first:border-l-0 relative',
                                            [0, 6].includes(i) && 'bg-muted/50',
                                        )}
                                        key={hours[0].toString()}
                                    >
                                        {hours.map((hour) => (
                                            <EventGroup key={hour.toString()} hour={hour} events={events} />
                                        ))}
                                        <DayEventsContainer
                                            events={events}
                                            dayDate={dayDate}
                                            onEventChange={handleEventChange}
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                <DragOverlay>
                    {activeEvent && (
                        <div className="rounded-sm border bg-background p-2 opacity-90 shadow-lg">
                            <EventCard event={activeEvent} isDragging />
                        </div>
                    )}
                </DragOverlay>
            </DndContext>

        </>
    );
};

export default CalendarWeekView;
