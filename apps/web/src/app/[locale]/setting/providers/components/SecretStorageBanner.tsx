'use client';

import { useTranslations } from 'next-intl';
import { ShieldAlert } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

/** Shown when the operating system cannot encrypt secrets: API-key Providers cannot be added, local ones still can. */
const SecretStorageBanner = () => {
    const t = useTranslations('providers');

    return (
        <Alert className="rounded-2xl border-transparent bg-destructive-soft text-destructive-soft-foreground [&>svg]:text-destructive-soft-foreground">
            <ShieldAlert className="size-4" aria-hidden="true" />
            <AlertTitle className="font-semibold leading-snug">{t('secretStorageBanner.title')}</AlertTitle>
            <AlertDescription className="text-sm-compact">{t('secretStorageBanner.description')}</AlertDescription>
        </Alert>
    );
};

export default SecretStorageBanner;
