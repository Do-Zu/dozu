'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import ManageUsageLink from '@/components/ai/ManageUsageLink';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { ProviderPreset } from '@/constants/providerPresets';
import type { ConnectionView } from '@/types/ai/providerConnection';
import { findUnseenPlanNotice, markPlanNoticeSeen } from '@/utils/ai/planNotice';

interface PlanNoticeDialogProps {
    connections: ConnectionView[];
    /** While another dialog is open, the notice waits for it to close. */
    isHeld: boolean;
}

export const PlanNoticeContent = ({ preset, onDone }: { preset: ProviderPreset; onDone: () => void }) => {
    const t = useTranslations('providers');
    const { planNotice, manageUsageUrl } = preset;
    if (!planNotice) return null;

    return (
        <>
            <DialogTitle className="text-lg">{t(planNotice.titleKey)}</DialogTitle>
            <DialogDescription className="leading-normal">{t(planNotice.bodyKey)}</DialogDescription>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1.5">
                {manageUsageUrl && <ManageUsageLink href={manageUsageUrl} />}
                <Button type="button" className="ml-auto rounded-3xl" onClick={onDone}>
                    {t('add.gotIt')}
                </Button>
            </div>
        </>
    );
};

/** Tells the Learner, the first time, that a Provider they signed in to uses their plan. */
const PlanNoticeDialog = ({ connections, isHeld }: PlanNoticeDialogProps) => {
    const [preset, setPreset] = useState<ProviderPreset | null>(null);

    // An effect, as what has been seen is only known in the browser.
    useEffect(() => {
        if (!isHeld) setPreset(findUnseenPlanNotice(connections));
    }, [connections, isHeld]);

    const dismiss = () => {
        if (preset) markPlanNoticeSeen(preset.kind);
        setPreset(null);
    };

    return (
        <Dialog open={preset !== null && !isHeld} onOpenChange={(isOpen) => !isOpen && dismiss()}>
            <DialogContent className="max-w-[calc(100%-32px)] gap-3.5 rounded-2xl p-6 text-sm sm:max-w-[480px] sm:rounded-2xl [&>button]:hidden">
                {preset && <PlanNoticeContent preset={preset} onDone={dismiss} />}
            </DialogContent>
        </Dialog>
    );
};

export default PlanNoticeDialog;
