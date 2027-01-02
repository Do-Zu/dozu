'use client';

import { createAutosaver, SaveStatus } from '@/components/schedule/autosave';
import LearningMethods from '@/components/schedule/LearningMethods';
import SessionLength from '@/components/schedule/SessionLength';
import { normalizeMethods } from '@/components/schedule/studyMethods';
import WeekGrid from '@/components/schedule/WeekGrid';
import { countHours, toFreeTime, toGrid, WeekGrid as Grid } from '@/components/schedule/weekGrid.utils';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useGetSchedulePreferences } from '@/hooks/useSchedule';
import { cn } from '@/lib/utils';
import { scheduleService } from '@/services/schedule';
import { IFreeTime, ISchedulePreference, IUpdateSchedulePreferencePayload } from '@/services/schedule/schedule.types';
import { useTranslations } from 'next-intl';
import { ReactNode, useRef, useState } from 'react';

const DEFAULT_MINUTES = 60;

/** The save replaces every field, so everything the server sent is kept, including what this page never shows. */
const toPayload = (saved: ISchedulePreference): IUpdateSchedulePreferencePayload => ({
    ...saved,
    preferences: {
        ...saved.preferences,
        studyDuration: saved.preferences?.studyDuration || DEFAULT_MINUTES,
        studyMethods: normalizeMethods(saved.preferences?.studyMethods ?? []),
    },
    studyPreferences: saved.studyPreferences ?? [],
    freeTime: saved.freeTime ?? {},
});

function Section({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
    return (
        <section aria-label={title} className={cn('flex flex-col gap-3 rounded-2xl border p-4', className)}>
            <h2 className="text-base font-semibold">{title}</h2>
            {children}
        </section>
    );
}

function ScheduleSettings({ initial }: { initial: IUpdateSchedulePreferencePayload }) {
    const t = useTranslations('schedule.setup');
    const [settings, setSettings] = useState(initial);
    const latest = useRef(initial);
    const [status, setStatus] = useState<SaveStatus>('saved');
    const [typing, setTyping] = useState(false);
    const [cleared, setCleared] = useState<IFreeTime | null>(null);
    const [saver] = useState(() =>
        createAutosaver<IUpdateSchedulePreferencePayload>(
            (payload) => scheduleService.updatePreferences(payload),
            setStatus,
        ),
    );

    const save = (change: (current: IUpdateSchedulePreferencePayload) => IUpdateSchedulePreferencePayload) => {
        latest.current = change(latest.current);
        setSettings(latest.current);
        saver.push(latest.current);
    };

    const setFreeTime = (freeTime: IFreeTime, undo: IFreeTime | null = null) => {
        setCleared(undo);
        save((current) => ({ ...current, freeTime }));
    };

    const setPreferences = (change: Partial<IUpdateSchedulePreferencePayload['preferences']>) =>
        save((current) => ({ ...current, preferences: { ...current.preferences, ...change } }));

    const grid = toGrid(settings.freeTime);
    const hours = countHours(grid);
    const shownStatus = typing ? 'saving' : status;

    return (
        <div className="flex flex-col gap-4">
            <section aria-label={t('freeTime.title')} className="flex flex-col gap-3 rounded-2xl border p-4">
                <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-60 flex-1">
                        <h2 className="text-base font-semibold">{t('freeTime.title')}</h2>
                        <p className="text-sm-compact text-muted-foreground">
                            {t('freeTime.hint')} {t('freeTime.total', { count: hours })}
                        </p>
                    </div>
                    <div
                        role="status"
                        className={cn(
                            'text-sm-compact font-medium',
                            shownStatus === 'saved' && 'text-success-text',
                            shownStatus === 'saving' && 'text-muted-foreground',
                            shownStatus === 'error' && 'text-destructive-text',
                        )}
                    >
                        {t(`status.${shownStatus}`)}
                    </div>
                    {shownStatus === 'error' && (
                        <Button variant="outline" size="sm" className="h-8" onClick={() => saver.retry()}>
                            {t('status.retry')}
                        </Button>
                    )}
                    {cleared && (
                        <Button variant="secondary" size="sm" className="h-8 text-link" onClick={() => setFreeTime(cleared)}>
                            {t('freeTime.undo')}
                        </Button>
                    )}
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-8"
                        disabled={hours === 0}
                        onClick={() => setFreeTime({}, settings.freeTime)}
                    >
                        {t('freeTime.clear')}
                    </Button>
                </div>
                <WeekGrid grid={grid} onChange={(next: Grid) => setFreeTime(toFreeTime(next))} />
            </section>

            <div className="flex flex-wrap items-stretch gap-4">
                <Section title={t('session.title')} className="flex-[1_1_280px]">
                    <SessionLength
                        value={settings.preferences.studyDuration}
                        onChange={(studyDuration) => setPreferences({ studyDuration })}
                        onTypingChange={setTyping}
                    />
                </Section>
                <Section title={t('methods.title')} className="flex-[2_1_460px]">
                    <LearningMethods
                        selected={settings.preferences.studyMethods}
                        onChange={(studyMethods) => setPreferences({ studyMethods })}
                    />
                </Section>
            </div>
        </div>
    );
}

export default function SetupForm() {
    const t = useTranslations('schedule.setup.load');
    const { data, loading, refetch } = useGetSchedulePreferences();

    if (loading) {
        return (
            <div role="status" aria-label={t('loading')} className="flex flex-col gap-4">
                <Skeleton className="h-80 rounded-2xl" />
                <Skeleton className="h-48 rounded-2xl" />
            </div>
        );
    }

    // Without what is stored there is nothing safe to edit: a save would overwrite it.
    if (!data) {
        return (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive p-4">
                <p className="text-sm font-medium text-destructive-text">{t('error')}</p>
                <Button variant="outline" size="sm" onClick={() => refetch()}>
                    {t('retry')}
                </Button>
            </div>
        );
    }

    return <ScheduleSettings initial={toPayload(data)} />;
}
