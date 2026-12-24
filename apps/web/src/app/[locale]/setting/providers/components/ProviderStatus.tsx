'use client';

import { useTranslations } from 'next-intl';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ProviderStatus } from '@/utils/ai/providerView';

const PILL = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold';

/** The status of a Provider Connection in a few words. Nothing when nothing can truthfully be said. */
export const ProviderStatusPill = ({ status }: { status: ProviderStatus | null }) => {
    const t = useTranslations('providers');

    switch (status?.type) {
        case 'needs-reentering':
            return (
                <span className={cn(PILL, 'bg-destructive-soft text-destructive-soft-foreground')}>
                    {t('card.needsReentering')}
                </span>
            );
        case 'sign-in-again':
            return (
                <span className={cn(PILL, 'bg-destructive-soft text-destructive-soft-foreground')}>
                    {t('card.signInAgain')}
                </span>
            );
        case 'not-listed':
            return (
                <span className={cn(PILL, 'bg-destructive-soft text-destructive-soft-foreground')}>
                    {t('status.modelsNotListed')}
                </span>
            );
        case 'no-models':
            return <span className={cn(PILL, 'bg-muted text-foreground')}>{t('row.noModelYet')}</span>;
        case 'connected':
            return (
                <span className={cn(PILL, 'bg-success-soft text-success-soft-foreground')}>
                    <CheckCircle2 className="size-[13px]" aria-hidden="true" />
                    {t('status.connected', { count: status.count })}
                </span>
            );
        default:
            return null;
    }
};

/** The line that goes with a status that needs explaining. */
export const ProviderStatusNote = ({ status, className }: { status: ProviderStatus | null; className?: string }) => {
    const t = useTranslations('providers');
    const text = 'text-sm-compact';

    switch (status?.type) {
        case 'needs-reentering':
        case 'sign-in-again':
            return (
                <p role="alert" className={cn(text, 'text-destructive-soft-foreground', className)}>
                    {status.type === 'sign-in-again' ? t('card.signInAgainHelp') : t('card.needsReenteringHelp')}
                </p>
            );
        case 'not-listed':
            return (
                <p role="alert" className={cn(text, 'flex items-start gap-2 text-destructive-soft-foreground', className)}>
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>{t('modelPicker.listError', { message: status.message })}</span>
                </p>
            );
        case 'no-models':
            return (
                <p className={cn(text, 'text-muted-foreground', className)}>
                    {status.isLocalRunner ? t('modelPicker.noModelsLocal') : t('modelPicker.noModels')}
                </p>
            );
        default:
            return null;
    }
};
