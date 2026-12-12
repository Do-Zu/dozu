'use client';

import { useEffect, useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
    CalendarCurrentDate,
    CalendarNextTrigger,
    CalendarPrevTrigger,
    CalendarTodayTrigger,
    CalendarViewTrigger,
    useCalendar,
} from '@/components/ui/full-calendar';
import CalendarDayView from '@/components/schedule/CalendarDayView';
import CalendarWeekView from '@/components/schedule/CalendarWeekView';
import SaveBar from '@/components/schedule/SaveBar';
import LoadingPage from '@/app/loading';

export default function CalendarView() {
    const { date, isLoading, handleGetGenerateScheduleEvent, view, hasUnsavedChanges, isSaving, saveChanges, discardChanges } =
        useCalendar();

    const t = useTranslations('schedule.calendar');

    const currentViewButton = useMemo(() => (view === 'day' ? t('controls.today') : t('controls.currentWeek')), [view]);

    useEffect(() => {
        handleGetGenerateScheduleEvent(date);
    }, []);

    return (
        <div className=" flex flex-col">
            {isLoading && <LoadingPage isOverlay={true} />}
            <div className="mt-6 flex items-center gap-2 px-6">
                <CalendarViewTrigger className="aria-[current=true]:bg-accent" view="day">
                    {t('view.day')}
                </CalendarViewTrigger>
                <CalendarViewTrigger view="week" className="aria-[current=true]:bg-accent">
                    {t('view.week')}
                </CalendarViewTrigger>

                <span className="flex-1" />

                <CalendarCurrentDate />

                <CalendarPrevTrigger>
                    <ChevronLeft size={20} />
                    <span className="sr-only">{t('controls.previous')}</span>
                </CalendarPrevTrigger>

                <CalendarTodayTrigger>{currentViewButton}</CalendarTodayTrigger>

                <CalendarNextTrigger>
                    <ChevronRight size={20} />
                    <span className="sr-only">{t('controls.next')}</span>
                </CalendarNextTrigger>
            </div>

            <div className=" flex-1 overflow-hidden px-6">
                <CalendarDayView />
                <CalendarWeekView />
            </div>

            <SaveBar isVisible={hasUnsavedChanges} onSave={saveChanges} onCancel={discardChanges} isLoading={isSaving} />
        </div>
    );
}
