import { ReactNode } from 'react';
import { TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

interface FitTabTriggerProps {
    value: string;
    label: string;
    icon: ReactNode;
    /** The open tab keeps its name a little longer than the others. */
    active: boolean;
    /** Shown before the icon. */
    children?: ReactNode;
}

/**
 * A tab that fits the room its bar has: icon and name, then the name alone, then the icon alone.
 * The TabsList around it must be the size container (`[container-type:inline-size]`).
 */
export function FitTabTrigger({ value, label, icon, active, children }: FitTabTriggerProps) {
    return (
        <TabsTrigger
            value={value}
            title={label}
            aria-label={label}
            className="flex flex-1 items-center gap-2 rounded-2xl px-2"
        >
            {children}
            <span className="flex shrink-0 [@container_(min-width:390px)_and_(max-width:499px)]:hidden">{icon}</span>
            <span
                className={cn(
                    'hidden',
                    active ? '[@container(min-width:290px)]:inline' : '[@container(min-width:390px)]:inline',
                )}
            >
                {label}
            </span>
        </TabsTrigger>
    );
}
