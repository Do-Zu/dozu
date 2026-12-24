'use client';

import { postRequest } from '@/api/api';
import { generateSchedule } from '@/app/[locale]/schedule/services/schedule.service';
import { toBatchUpdate, toCalendarEvents } from '@/app/[locale]/schedule/services/scheduleEvents';
import { ScheduleData, type ScheduleGenerateRequest } from '@/app/[locale]/schedule/types/schedule.type';
import { Button } from '@/components/ui/button';
import { toast } from '@/hooks/use-toast';
import usePost from '@/hooks/usePost';
import { cn } from '@/lib/utils';
import { VariantProps, cva } from 'class-variance-authority';
import {
    Locale,
    addDays,
    addWeeks,
    endOfWeek,
    format,
    isSameDay,
    isToday,
    setHours,
    startOfMonth,
    startOfWeek,
    subDays,
    subWeeks,
} from 'date-fns';
import { enUS } from 'date-fns/locale/en-US';
import { useTranslations } from 'next-intl';
import { ReactNode, createContext, forwardRef, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';

const monthEventVariants = cva('size-2 rounded-full', {
    variants: {
        variant: {
            default: 'bg-primary',
            blue: 'bg-blue-500',
            green: 'bg-green-500',
            pink: 'bg-pink-500',
            purple: 'bg-purple-500',
        },
    },
    defaultVariants: {
        variant: 'default',
    },
});

const dayEventVariants = cva('font-bold border-l-4 rounded-sm p-2 text-xs', {
    variants: {
        variant: {
            default: 'bg-muted/30 text-muted-foreground border-muted',
            blue: 'bg-blue-500/30 text-blue-600 border-blue-500',
            green: 'bg-green-500/30 text-green-600 border-green-500',
            pink: 'bg-pink-500/30 text-pink-600 border-pink-500',
            purple: 'bg-purple-500/30 text-purple-600 border-purple-500',
        },
    },
    defaultVariants: {
        variant: 'default',
    },
});

type View = 'day' | 'week' | 'month' | 'year';

type ContextType = {
    view: View;
    isLoading: boolean;
    error: string | null;
    setView: (view: View) => void;
    date: Date;
    setDate: (date: Date) => void;
    events: CalendarEvent[];
    locale: Locale;
    /** Changes the events on screen; they are unsaved until saveChanges. */
    setEvents: (date: CalendarEvent[]) => void;
    hasUnsavedChanges: boolean;
    isSaving: boolean;
    saveChanges: () => Promise<void>;
    discardChanges: () => void;
    onChangeView?: (view: View) => void;
    onEventClick?: (event: CalendarEvent) => void;
    handleChangeWeek: (type: 'next' | 'previous') => void;
    handleGetGenerateScheduleEvent: (date: Date) => Promise<void>;
    enableHotkeys?: boolean;
    today: Date;
};

const Context = createContext<ContextType>({} as ContextType);

export type CalendarEvent = {
    id: string;
    type?: string;
    topicId: number;
    start: Date ;
    end: Date;
    title: string;
    color?: VariantProps<typeof monthEventVariants>['variant'];
    priority?: number;
    description?: string | null;
    amountItem?: number;
};

type CalendarProps = {
    children: ReactNode;
    defaultDate?: Date;
    events?: CalendarEvent[];
    view?: View;
    locale?: Locale;
    enableHotkeys?: boolean;
    onChangeView?: (view: View) => void;
    onEventClick?: (event: CalendarEvent) => void;
};

const Calendar = ({
    children,
    defaultDate = new Date(),
    locale = enUS,
    enableHotkeys = true,
    view: _defaultMode = 'week',
    onEventClick,
    events: defaultEvents = [],
    onChangeView,
}: CalendarProps) => {
    const [view, setView] = useState<View>(_defaultMode);
    const [date, setDate] = useState(defaultDate);
    const [events, setEvents] = useState<CalendarEvent[]>(defaultEvents);
    const [savedEvents, setSavedEvents] = useState<CalendarEvent[]>(events);
    const [isSaving, setIsSaving] = useState(false);
    const t = useTranslations('schedule.saveBar');

    const loadEvents = (loaded: CalendarEvent[]) => {
        setEvents(loaded);
        setSavedEvents(loaded);
    };

    const saveChanges = async () => {
        if (events.length === 0) return;

        setIsSaving(true);
        try {
            await postRequest('/schedule/batch/session', toBatchUpdate(events));
            setSavedEvents(events);
        } catch {
            toast({ description: t('errorSaveMessage') });
        } finally {
            setIsSaving(false);
        }
    };

    const {
        loading,
        execute,
        error,
        data: response,
    } = usePost<ScheduleGenerateRequest, ScheduleData>(generateSchedule, 'POST');

    const changeView = (view: View) => {
        setView(view);
        onChangeView?.(view);
    };

    useHotkeys('m', () => changeView('month'), {
        enabled: enableHotkeys,
    });

    useHotkeys('w', () => changeView('week'), {
        enabled: enableHotkeys,
    });

    useHotkeys('y', () => changeView('year'), {
        enabled: enableHotkeys,
    });

    useHotkeys('d', () => changeView('day'), {
        enabled: enableHotkeys,
    });

    const handleGetGenerateScheduleEvent = async (date: Date) => {
        const startDateOfWeek = startOfWeek(date, { weekStartsOn: 1 });
        const endDateOfWeek = endOfWeek(date, { weekStartsOn: 1 });

        const request: ScheduleGenerateRequest = {
            fromDate: format(startDateOfWeek, 'yyyy-MM-dd'),
            toDate: format(endDateOfWeek, 'yyyy-MM-dd'),
        };

        await execute(request);
    };

    const handleResponseGetSchedule = useCallback(() => {
        if (!response) {
            toast({
                description: 'Schedule data not found for the selected week.',
            });
            return;
        }

        const { schedules } = response;

        if (!schedules || Object.keys(schedules).length === 0) {
            toast({
                description: 'No schedules found for the selected week.',
            });
            loadEvents([]);
            return;
        }

        loadEvents(toCalendarEvents(schedules));
    }, [response]);

    const handleChangeWeek = useCallback(
        async (type: 'next' | 'previous') => {
            const dateNextWeek = type === 'next' ? addWeeks(date, 1) : subWeeks(date, 1);
            await handleGetGenerateScheduleEvent(dateNextWeek);

            setDate(dateNextWeek);
        },
        [date],
    );

    useEffect(() => {
        if (response) {
            handleResponseGetSchedule();
        }
    }, [response]);

    return (
        <Context.Provider
            value={{
                isLoading: loading,
                error,
                view,
                setView,
                date,
                setDate,
                events,
                setEvents,
                hasUnsavedChanges: events !== savedEvents,
                isSaving,
                saveChanges,
                discardChanges: () => setEvents(savedEvents),
                locale,
                enableHotkeys,
                onEventClick,
                handleChangeWeek,
                handleGetGenerateScheduleEvent,
                onChangeView,
                today: new Date(),
            }}
        >
            {children}
        </Context.Provider>
    );
};

export const useCalendar = () => useContext(Context);

const CalendarViewTrigger = forwardRef<
    HTMLButtonElement,
    React.HTMLAttributes<HTMLButtonElement> & {
        view: View;
    }
>(({ children, view, ...props }) => {
    const { view: currentView, setView, onChangeView } = useCalendar();

    return (
        <Button
            aria-current={currentView === view}
            size="sm"
            variant="ghost"
            {...props}
            onClick={() => {
                setView(view);
                onChangeView?.(view);
            }}
        >
            {children}
        </Button>
    );
});
CalendarViewTrigger.displayName = 'CalendarViewTrigger';

// const CalendarMonthView = () => {
//     const { date, view, events, locale } = useCalendar();

//     const monthDates = useMemo(() => getDaysInMonth(date), [date]);
//     const weekDays = useMemo(() => generateWeekdays(locale), [locale]);

//     if (view !== 'month') return null;

//     return (
//         <div className="h-full flex flex-col">
//             <div className="grid grid-cols-7 gap-px sticky top-0 bg-background border-b">
//                 {weekDays.map((day, i) => (
//                     <div
//                         key={day}
//                         className={cn(
//                             'mb-2 text-right text-sm text-muted-foreground pr-2',
//                             [0, 6].includes(i) && 'text-muted-foreground/50',
//                         )}
//                     >
//                         {day}
//                     </div>
//                 ))}
//             </div>
//             <div className="grid overflow-hidden -mt-px flex-1 auto-rows-fr p-px grid-cols-7 gap-px">
//                 {monthDates.map((_date) => {
//                     const currentEvents = events.filter((event) => isSameDay(event.start, _date));

//                     return (
//                         <div
//                             className={cn(
//                                 'ring-1 p-2 text-sm text-muted-foreground ring-border overflow-auto',
//                                 !isSameMonth(date, _date) && 'text-muted-foreground/50',
//                             )}
//                             key={_date.toString()}
//                         >
//                             <span
//                                 className={cn(
//                                     'size-6 grid place-items-center rounded-full mb-1 sticky top-0',
//                                     isToday(_date) && 'bg-primary text-primary-foreground',
//                                 )}
//                             >
//                                 {format(_date, 'd')}
//                             </span>

//                             {currentEvents.map((event) => {
//                                 return (
//                                     <div key={event.id} className="px-1 rounded-sm text-sm flex items-center gap-1">
//                                         <div
//                                             className={cn('shrink-0', monthEventVariants({ variant: event.color }))}
//                                         ></div>
//                                         <span className="flex-1 truncate">{event.title}</span>
//                                         <time className="tabular-nums text-muted-foreground/50 text-xs">
//                                             {format(event.start, 'HH:mm')}
//                                         </time>
//                                     </div>
//                                 );
//                             })}
//                         </div>
//                     );
//                 })}
//             </div>
//         </div>
//     );
// };

// const CalendarYearView = () => {
//     const { view, date, today, locale } = useCalendar();

//     const months = useMemo(() => {
//         if (!view) {
//             return [];
//         }

//         return Array.from({ length: 12 }).map((_, i) => {
//             return getDaysInMonth(setMonth(date, i));
//         });
//     }, [date, view]);

//     const weekDays = useMemo(() => generateWeekdays(locale), [locale]);

//     if (view !== 'year') return null;

//     return (
//         <div className="grid grid-cols-4 gap-10 overflow-auto h-full">
//             {months.map((days, i) => (
//                 <div key={days[0].toString()}>
//                     <span className="text-xl">{i + 1}</span>

//                     <div className="grid grid-cols-7 gap-2 my-5">
//                         {weekDays.map((day) => (
//                             <div key={day} className="text-center text-xs text-muted-foreground">
//                                 {day}
//                             </div>
//                         ))}
//                     </div>

//                     <div className="grid gap-x-2 text-center grid-cols-7 text-xs tabular-nums">
//                         {days.map((_date) => {
//                             return (
//                                 <div
//                                     key={_date.toString()}
//                                     className={cn(getMonth(_date) !== i && 'text-muted-foreground')}
//                                 >
//                                     <div
//                                         className={cn(
//                                             'aspect-square grid place-content-center size-full tabular-nums',
//                                             isSameDay(today, _date) &&
//                                                 getMonth(_date) === i &&
//                                                 'bg-primary text-primary-foreground rounded-full',
//                                         )}
//                                     >
//                                         {format(_date, 'd')}
//                                     </div>
//                                 </div>
//                             );
//                         })}
//                     </div>
//                 </div>
//             ))}
//         </div>
//     );
// };

const CalendarNextTrigger = forwardRef<HTMLButtonElement, React.HTMLAttributes<HTMLButtonElement>>(
    ({ children, onClick, ...props }, ref) => {
        const { date, setDate, view, enableHotkeys, handleChangeWeek } = useCalendar();

        const next = useCallback(() => {
            if (view === 'day') {
                setDate(addDays(date, 1));
            } else if (view === 'week') {
                handleChangeWeek('next');
            }
        }, [date, view, setDate]);

        useHotkeys('ArrowRight', () => next(), {
            enabled: enableHotkeys,
        });

        return (
            <Button
                size="icon"
                variant="outline"
                ref={ref}
                {...props}
                onClick={(e) => {
                    next();
                    onClick?.(e);
                }}
            >
                {children}
            </Button>
        );
    },
);
CalendarNextTrigger.displayName = 'CalendarNextTrigger';

const CalendarPrevTrigger = forwardRef<HTMLButtonElement, React.HTMLAttributes<HTMLButtonElement>>(
    ({ children, onClick, ...props }, ref) => {
        const { date, setDate, view, enableHotkeys, handleChangeWeek } = useCalendar();

        useHotkeys('ArrowLeft', () => prev(), {
            enabled: enableHotkeys,
        });

        const prev = useCallback(() => {
            if (view === 'day') {
                setDate(subDays(date, 1));
            } else if (view === 'week') {
                handleChangeWeek('previous');
            }
        }, [date, view, setDate]);

        return (
            <Button
                size="icon"
                variant="outline"
                ref={ref}
                {...props}
                onClick={(e) => {
                    prev();
                    onClick?.(e);
                }}
            >
                {children}
            </Button>
        );
    },
);
CalendarPrevTrigger.displayName = 'CalendarPrevTrigger';

const CalendarTodayTrigger = forwardRef<HTMLButtonElement, React.HTMLAttributes<HTMLButtonElement>>(
    ({ children, onClick, ...props }, ref) => {
        const { setDate, enableHotkeys, today, view, handleGetGenerateScheduleEvent } = useCalendar();

        useHotkeys('t', () => jumpToToday(), {
            enabled: enableHotkeys,
        });

        const jumpToToday = useCallback(() => {
            setDate(today);
        }, [today, setDate]);

        const handleClickCallback = (e: React.MouseEvent<HTMLButtonElement>) => {
            jumpToToday();
            onClick?.(e);

            if (view === 'week') {
                // If the current view is 'week', fetch events for the current week
                handleGetGenerateScheduleEvent(today);
            } else if (view === 'day') {
                // If the current view is 'day', fetch events for the current day
                // Current logic will be inherited from week, so no need to call again
            }
        };

        return (
            <Button variant="outline" ref={ref} {...props} onClick={handleClickCallback}>
                {children}
            </Button>
        );
    },
);
CalendarTodayTrigger.displayName = 'CalendarTodayTrigger';

const CalendarCurrentDate = () => {
    const { date, view } = useCalendar();

    return (
        <time dateTime={date.toISOString()} className="tabular-nums">
            {format(date, view === 'day' ? 'dd MMMM yyyy' : 'MMMM yyyy')}
        </time>
    );
};

const TimeTable = () => {
    const now = new Date();

    return (
        <div className="pr-2 w-12">
            {Array.from(Array(25).keys()).map((hour) => {
                return (
                    <div className="text-right relative text-xs text-muted-foreground/50 h-20 last:h-0" key={hour}>
                        {now.getHours() === hour && (
                            <div
                                className="absolute  left-full translate-x-2 w-dvw h-[2px] bg-destructive"
                                style={{
                                    top: `${(now.getMinutes() / 60) * 100}%`,
                                }}
                            >
                                <div className="size-2 rounded-full bg-destructive absolute left-0 top-1/2 -translate-x-1/2 -translate-y-1/2"></div>
                            </div>
                        )}
                        <p className="top-0 -translate-y-1/2">{hour === 24 ? 0 : hour}:00</p>
                    </div>
                );
            })}
        </div>
    );
};

const getDaysInMonth = (date: Date) => {
    const startOfMonthDate = startOfMonth(date);
    const startOfWeekForMonth = startOfWeek(startOfMonthDate, {
        weekStartsOn: 0,
    });

    let currentDate = startOfWeekForMonth;
    const calendar = [];

    while (calendar.length < 42) {
        calendar.push(new Date(currentDate));
        currentDate = addDays(currentDate, 1);
    }

    return calendar;
};

const generateWeekdays = (locale: Locale) => {
    const daysOfWeek = [];
    for (let i = 0; i < 7; i++) {
        const date = addDays(startOfWeek(new Date(), { weekStartsOn: 0 }), i);
        daysOfWeek.push(format(date, 'EEEEEE', { locale }));
    }
    return daysOfWeek;
};

export {
    Calendar,
    CalendarCurrentDate,
    CalendarNextTrigger,
    CalendarPrevTrigger,
    CalendarTodayTrigger,
    CalendarViewTrigger,
};
