'use client';

import { ComponentPropsWithoutRef, ReactNode, useLayoutEffect, useRef } from 'react';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { fitTabs } from '../../utils/fitTabs.utils';

/**
 * A tab bar whose tabs fit the room it has: icon and name, then the name alone, then icons with the open
 * tab's name, then icons alone. Its width must come from its parent, not from its tabs.
 */
export function FitTabsList({ className, ...props }: ComponentPropsWithoutRef<typeof TabsList>) {
    const ref = useRef<HTMLDivElement>(null);

    // after every render: the names or the open tab may have changed
    useLayoutEffect(() => {
        const bar = ref.current;
        if (!bar) return;
        const fit = () => fitTabs(bar);
        fit();
        const observer = new ResizeObserver(fit);
        observer.observe(bar);
        void document.fonts?.ready.then(fit);
        return () => observer.disconnect();
    });

    return <TabsList ref={ref} className={cn('group/fit flex min-w-0 justify-start', className)} {...props} />;
}

interface FitTabTriggerProps {
    value: string;
    label: string;
    icon: ReactNode;
    /** The open tab keeps its name a little longer than the others. */
    active: boolean;
    /** Shown before the icon. */
    children?: ReactNode;
}

/** A tab of a FitTabsList. A hidden name stays as the accessible name and tooltip. */
export function FitTabTrigger({ value, label, icon, active, children }: FitTabTriggerProps) {
    return (
        <TabsTrigger
            value={value}
            title={label}
            aria-label={label}
            className="flex flex-1 items-center gap-2 rounded-2xl px-2"
        >
            {children}
            <span className="flex shrink-0 group-data-[fit=names]/fit:hidden">{icon}</span>
            <span className={cn('group-data-[fit=icons]/fit:hidden', !active && 'group-data-[fit=active]/fit:hidden')}>
                {label}
            </span>
        </TabsTrigger>
    );
}
