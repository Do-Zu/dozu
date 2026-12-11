'use client';

import { useTranslations } from 'next-intl';
import { ShieldAlert } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

/** Shown when the operating system cannot encrypt secrets: API-key Providers cannot be added, local ones still can. */
const SecretStorageBanner = () => {
    const t = useTranslations('providers');

    return (
        <Alert variant="destructive">
            <ShieldAlert className="size-4" aria-hidden="true" />
            <AlertTitle>{t('secretStorageBanner.title')}</AlertTitle>
            <AlertDescription>{t('secretStorageBanner.description')}</AlertDescription>
        </Alert>
    );
};

export default SecretStorageBanner;
