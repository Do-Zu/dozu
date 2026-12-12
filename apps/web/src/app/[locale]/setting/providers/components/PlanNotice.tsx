'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { ProviderPreset } from '@/constants/providerPresets';

interface PlanNoticeProps {
    preset: ProviderPreset;
    onDone: () => void;
}

/** What a Learner is told once a Provider that draws on their plan is connected. */
const PlanNotice = ({ preset, onDone }: PlanNoticeProps) => {
    const t = useTranslations('providers');
    const { planNotice, manageUsageUrl } = preset;
    if (!planNotice) return null;

    return (
        <div className="space-y-4">
            <DialogHeader>
                <DialogTitle>{t(planNotice.titleKey)}</DialogTitle>
                <DialogDescription>{t(planNotice.bodyKey)}</DialogDescription>
            </DialogHeader>
            {manageUsageUrl && (
                <a href={manageUsageUrl} target="_blank" rel="noreferrer" className="text-sm underline">
                    {t('card.manageUsage')}
                </a>
            )}
            <DialogFooter>
                <Button type="button" onClick={onDone}>
                    {t('add.gotIt')}
                </Button>
            </DialogFooter>
        </div>
    );
};

export default PlanNotice;
