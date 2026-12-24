import React from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export default function DefaultGenerateButton({ onClick }: { onClick: () => void | Promise<void> }) {
    const t = useTranslations('generate.stream');
    return (
        <Button className="rounded-2xl" onClick={onClick}>
            {t('start')}
        </Button>
    );
}
