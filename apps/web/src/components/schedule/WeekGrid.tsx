'use client';

import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Cell, DAYS, HOURS, paintBlock, toggleDay, WeekGrid as Grid } from './weekGrid.utils';

type Drag = { from: Cell; to: Cell; on: boolean };

type Props = {
    grid: Grid;
    /** Called once per edit: a drag reports when it is released. */
    onChange: (grid: Grid) => void;
};

const cellAt = (x: number, y: number): Cell | null => {
    const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-day]');
    return element ? { day: Number(element.dataset.day), hour: Number(element.dataset.hour) } : null;
};

const formatHour = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

export default function WeekGrid({ grid, onChange }: Props) {
    const t = useTranslations('schedule.setup');
    const [drag, setDrag] = useState<Drag | null>(null);
    const dragRef = useRef<Drag | null>(null);
    const shown = drag ? paintBlock(grid, drag.from, drag.to, drag.on) : grid;
    const dragging = drag !== null;

    const moveDrag = (next: Drag | null) => {
        dragRef.current = next;
        setDrag(next);
    };

    useEffect(() => {
        if (!dragging) return;

        const move = (event: PointerEvent) => {
            const to = cellAt(event.clientX, event.clientY);
            if (to && dragRef.current) moveDrag({ ...dragRef.current, to });
        };
        const release = () => {
            const current = dragRef.current;
            moveDrag(null);
            if (current) onChange(paintBlock(grid, current.from, current.to, current.on));
        };
        const cancel = () => moveDrag(null);

        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', release);
        window.addEventListener('pointercancel', cancel);
        return () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', release);
            window.removeEventListener('pointercancel', cancel);
        };
    }, [dragging, grid, onChange]);

    return (
        <div className="grid touch-none select-none grid-cols-[2.5rem_repeat(24,minmax(0,1fr))] items-center gap-px sm:gap-[3px]">
            <span />
            {HOURS.map((hour) => (
                <span key={hour} aria-hidden className="text-center text-2xs text-muted-foreground">
                    {/* Narrow screens only have room for every third hour. */}
                    <span className={cn(hour % 3 !== 0 && 'hidden md:inline')}>{hour}</span>
                </span>
            ))}
            {DAYS.map((day, dayIndex) => (
                <Fragment key={day}>
                    <button
                        type="button"
                        aria-label={t('freeTime.toggleDay', { day: t(`days.${day}.long`) })}
                        onClick={() => onChange(toggleDay(grid, dayIndex))}
                        className="h-8 rounded-md text-left text-sm-compact font-semibold outline-none hover:text-link focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        {t(`days.${day}.short`)}
                    </button>
                    {HOURS.map((hour) => {
                        const on = shown[dayIndex][hour];
                        const cell = { day: dayIndex, hour };
                        return (
                            <button
                                key={hour}
                                type="button"
                                data-day={dayIndex}
                                data-hour={hour}
                                aria-pressed={on}
                                aria-label={t('freeTime.cell', {
                                    day: t(`days.${day}.long`),
                                    time: formatHour(hour),
                                })}
                                onPointerDown={(event) => {
                                    if (event.button !== 0) return;
                                    event.preventDefault();
                                    moveDrag({ from: cell, to: cell, on: !on });
                                }}
                                // Keyboard activation only: a pointer's click is already handled by the drag.
                                onClick={(event) => {
                                    if (event.detail === 0) onChange(paintBlock(grid, cell, cell, !on));
                                }}
                                className={cn(
                                    'h-8 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring sm:rounded-md',
                                    on ? 'bg-brand' : 'bg-muted hover:bg-brand/30',
                                )}
                            />
                        );
                    })}
                </Fragment>
            ))}
        </div>
    );
}
