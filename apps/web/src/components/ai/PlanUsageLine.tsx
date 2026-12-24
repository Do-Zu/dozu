'use client';

import { useTranslations } from 'next-intl';
import { findPreset } from '@/constants/providerPresets';
import { cn } from '@/lib/utils';
import ManageUsageLink from './ManageUsageLink';

interface PlanUsageLineProps {
    /** The Provider kind that is in use. Nothing is shown for one that does not draw on a plan. */
    kind: string;
    /** `inline` reads as one sentence; `spread` puts the label and the link at the two ends. */
    layout: 'inline' | 'spread';
    className?: string;
}

/** Says that the Learner's plan is what pays for the replies, with where to manage its use. */
const PlanUsageLine = ({ kind, layout, className }: PlanUsageLineProps) => {
    const t = useTranslations('providers');
    const { planNotice, manageUsageUrl } = findPreset(kind) ?? {};
    if (!planNotice) return null;

    return (
        <p
            className={cn(
                'flex flex-wrap items-center gap-x-2.5 gap-y-1',
                layout === 'spread' && 'justify-between',
                className,
            )}
        >
            <span className={layout === 'inline' ? 'font-semibold' : 'text-muted-foreground'}>
                {t(planNotice.labelKey)}
            </span>
            {layout === 'inline' && (
                <span className="text-muted-foreground" aria-hidden="true">
                    ·
                </span>
            )}
            {manageUsageUrl && <ManageUsageLink href={manageUsageUrl} />}
        </p>
    );
};

export default PlanUsageLine;
