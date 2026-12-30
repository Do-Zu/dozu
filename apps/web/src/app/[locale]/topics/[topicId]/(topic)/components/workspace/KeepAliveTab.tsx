'use client';

import { ComponentPropsWithoutRef, createContext, useContext, useEffect, useMemo, useState } from 'react';
import { TabsContent } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { createTabHold } from '../../utils/tabHold.utils';

interface KeptTab {
    hold: () => () => void;
    shown: boolean;
}

const KeptTabContext = createContext<KeptTab | null>(null);

/**
 * A `TabsContent` that stays mounted, out of sight, while something in it has work to lose (`useKeepTabMounted`).
 * After the work ends it stays until the Learner has been back to it, so a finished result is there to see.
 */
export function KeepAliveTabsContent({
    active,
    className,
    children,
    ...props
}: ComponentPropsWithoutRef<typeof TabsContent> & { active: boolean }) {
    const [kept, setKept] = useState(false);
    const [tabHold] = useState(() => createTabHold(setKept));
    const context = useMemo(() => ({ hold: tabHold.hold, shown: active }), [tabHold, active]);

    useEffect(() => {
        if (!active) tabHold.leave();
    }, [active, tabHold]);

    return (
        <TabsContent {...props} forceMount={kept || undefined} className={cn('data-[state=inactive]:hidden', className)}>
            <KeptTabContext.Provider value={context}>{children}</KeptTabContext.Provider>
        </TabsContent>
    );
}

/** Keeps the lesson tab around this component mounted while `needed`. Does nothing outside the lesson tabs. */
export function useKeepTabMounted(needed: boolean) {
    const hold = useContext(KeptTabContext)?.hold;

    useEffect(() => {
        if (needed) return hold?.();
    }, [needed, hold]);
}

/** False in a lesson tab that is mounted but out of sight: it must not answer the keyboard or move the Learner. */
export function useTabShown() {
    return useContext(KeptTabContext)?.shown ?? true;
}
